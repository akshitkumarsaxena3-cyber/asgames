import os
import re
import time
import random
import sqlite3
import datetime
import threading
from functools import wraps
try:
    import requests
    from bs4 import BeautifulSoup
except ImportError:
    requests = None
    BeautifulSoup = None

from flask import Flask, render_template, request, jsonify, session, send_file
from werkzeug.security import generate_password_hash, check_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "asgames.db")

app = Flask(__name__, template_folder="templates", static_folder="static")
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "asgames_secret_key_super_secure_2026_91club")
app.config["TEMPLATES_AUTO_RELOAD"] = True
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0

try:
    from flask_socketio import SocketIO
    socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading")
except ImportError:
    class DummySocketIO:
        def emit(self, *args, **kwargs): pass
        def on(self, *args, **kwargs):
            def decorator(f): return f
            return decorator
        def run(self, *args, **kwargs): pass
    socketio = DummySocketIO()

# Database Helper
def get_db():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    c = conn.cursor()
    
    # Users table
    c.execute('''
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phone TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        plain_password TEXT,
        invitation_code TEXT UNIQUE NOT NULL,
        referred_by TEXT,
        balance REAL DEFAULT 100.0,
        role TEXT DEFAULT 'user',
        status TEXT DEFAULT 'active',
        vip_level INTEGER DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    ''')
    
    # Try adding plain_password column if db already existed without it
    try:
        c.execute("ALTER TABLE users ADD COLUMN plain_password TEXT")
    except sqlite3.OperationalError:
        pass  # already exists
        
    # Saved Withdrawal Accounts (Bank & UPI)
    c.execute('''
    CREATE TABLE IF NOT EXISTS user_bank_cards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        type TEXT NOT NULL,  -- 'bank' or 'upi'
        holder_name TEXT NOT NULL,
        account_number TEXT,
        ifsc_code TEXT,
        bank_name TEXT,
        upi_id TEXT,
        is_default INTEGER DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    ''')
    
    # Game rounds table (Win Go 1M)
    c.execute('''
    CREATE TABLE IF NOT EXISTS game_rounds (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        period_id TEXT UNIQUE NOT NULL,
        game_type TEXT DEFAULT 'wingo_1m',
        result_number INTEGER,
        result_color TEXT,
        result_size TEXT,
        status TEXT DEFAULT 'betting',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    ''')
    
    # Win Go Bets table
    c.execute('''
    CREATE TABLE IF NOT EXISTS bets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        period_id TEXT NOT NULL,
        game_type TEXT DEFAULT 'wingo_1m',
        select_type TEXT NOT NULL,
        select_value TEXT NOT NULL,
        amount REAL NOT NULL,
        multiplier INTEGER DEFAULT 1,
        total_amount REAL NOT NULL,
        fee REAL DEFAULT 0,
        payout REAL DEFAULT 0,
        status TEXT DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    ''')
    
    # Satta Live Results table (Gali, Disawar, Faridabad, Ghaziabad)
    c.execute('''
    CREATE TABLE IF NOT EXISTS satta_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        market TEXT NOT NULL,
        result_date TEXT NOT NULL,
        result_number TEXT NOT NULL,
        source TEXT DEFAULT 'internet',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(market, result_date)
    )
    ''')
    
    # Satta Bets table
    c.execute('''
    CREATE TABLE IF NOT EXISTS satta_bets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        market TEXT NOT NULL,
        bet_date TEXT NOT NULL,
        bet_type TEXT NOT NULL,  -- 'jodi', 'haruf_andar', 'haruf_bahar'
        number TEXT NOT NULL,
        amount REAL NOT NULL,
        payout REAL DEFAULT 0,
        status TEXT DEFAULT 'pending',  -- 'pending', 'won', 'lost'
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    ''')
    
    # Ludo Bets table
    c.execute('''
    CREATE TABLE IF NOT EXISTS ludo_bets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        bet_type TEXT NOT NULL,  -- 'exact_number', 'high_low', 'odd_even'
        bet_value TEXT NOT NULL,
        amount REAL NOT NULL,
        dice_rolled INTEGER,
        payout REAL DEFAULT 0,
        status TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    ''')
    
    # Transactions table
    c.execute('''
    CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        type TEXT NOT NULL,
        amount REAL NOT NULL,
        status TEXT DEFAULT 'pending',
        method TEXT,
        tx_id TEXT,
        account_info TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    ''')
    
    # System settings
    c.execute('''
    CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
    )
    ''')
    
    default_settings = [
        ("game_mode", "house_edge"),
        ("next_result_override", ""),
        ("site_name", "AS Games"),
        ("upi_id", "asgames@okaxis"),
        ("upi_title", "AS Games Official"),
        ("easypaisa_title", "AS Games Official"),
        ("easypaisa_number", "03001234567"),
        ("jazzcash_title", "AS Games Finance"),
        ("jazzcash_number", "03121234567"),
        ("bank_name", "HBL / SBI Bank"),
        ("bank_account", "12345678901234"),
        ("bank_ifsc", "ASGM0001234"),
        ("usdt_address", "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"),
        ("min_deposit", "200"),
        ("min_withdraw", "500"),
        ("telegram_support", "https://t.me/asgames_support"),
        ("ludo_bot_mode", "smart"),       # 'smart', 'house_edge', 'fair', 'player_win'
        ("ludo_commission", "10")         # 10% platform rake
    ]
    for k, v in default_settings:
        c.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", (k, v))
        
    # Create Default Admin if missing
    c.execute("SELECT id FROM users WHERE phone = ?", ("admin",))
    if not c.fetchone():
        admin_pass = generate_password_hash("admin123456")
        c.execute('''
        INSERT INTO users (phone, password_hash, plain_password, invitation_code, balance, role, vip_level)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ''', ("admin", admin_pass, "admin123456", "ASADMIN", 9999999.0, "admin", 10))
    else:
        # update plain_password for admin
        c.execute("UPDATE users SET plain_password = 'admin123456' WHERE phone = 'admin'")
        
    conn.commit()
    conn.close()

init_db()

# Game State in memory (Win Go)
game_state = {
    "period_id": "",
    "seconds_remaining": 60,
    "status": "betting"
}

def get_number_meta(num):
    size = "big" if num >= 5 else "small"
    if num == 0:
        color = "red_violet"
    elif num == 5:
        color = "green_violet"
    elif num in [1, 3, 7, 9]:
        color = "green"
    else:
        color = "red"
    return color, size

def generate_period_id():
    now = datetime.datetime.now()
    date_str = now.strftime("%Y%m%d")
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    minutes_passed = int((now - midnight).total_seconds() // 60) + 1
    return f"{date_str}{minutes_passed:04d}"

def calculate_payout(bet, winning_number, winning_color, winning_size):
    select_type = bet["select_type"]
    select_value = bet["select_value"]
    net_bet = bet["total_amount"] * 0.98  # 2% fee
    
    if select_type == "number":
        if int(select_value) == winning_number:
            return net_bet * 9.0
        return 0
    elif select_type == "size":
        if select_value.lower() == winning_size.lower():
            return net_bet * 2.0
        return 0
    elif select_type == "color":
        color_req = select_value.lower()
        if color_req == "violet":
            if winning_number in [0, 5]:
                return net_bet * 4.5
        elif color_req == "green":
            if winning_number in [1, 3, 7, 9]:
                return net_bet * 2.0
            elif winning_number == 5:
                return net_bet * 1.5
        elif color_req == "red":
            if winning_number in [2, 4, 6, 8]:
                return net_bet * 2.0
            elif winning_number == 0:
                return net_bet * 1.5
    return 0

def settle_round(period_id):
    conn = get_db()
    c = conn.cursor()
    
    c.execute("SELECT value FROM settings WHERE key = 'next_result_override'")
    override_row = c.fetchone()
    override = override_row["value"] if override_row else ""
    
    c.execute("SELECT value FROM settings WHERE key = 'game_mode'")
    mode_row = c.fetchone()
    game_mode = mode_row["value"] if mode_row else "house_edge"
    
    c.execute("SELECT * FROM bets WHERE period_id = ? AND status = 'pending'", (period_id,))
    bets = [dict(r) for r in c.fetchall()]
    
    winning_number = None
    if override and override.isdigit() and 0 <= int(override) <= 9:
        winning_number = int(override)
        c.execute("UPDATE settings SET value = '' WHERE key = 'next_result_override'")
    elif game_mode == "house_edge" and bets:
        lowest_payout = float('inf')
        best_numbers = []
        for test_num in range(10):
            test_color, test_size = get_number_meta(test_num)
            total_test_payout = sum(calculate_payout(b, test_num, test_color, test_size) for b in bets)
            if total_test_payout < lowest_payout:
                lowest_payout = total_test_payout
                best_numbers = [test_num]
            elif total_test_payout == lowest_payout:
                best_numbers.append(test_num)
        winning_number = random.choice(best_numbers)
    else:
        winning_number = random.randint(0, 9)
        
    winning_color, winning_size = get_number_meta(winning_number)
    
    c.execute('''
    INSERT OR REPLACE INTO game_rounds (period_id, game_type, result_number, result_color, result_size, status)
    VALUES (?, 'wingo_1m', ?, ?, ?, 'completed')
    ''', (period_id, winning_number, winning_color, winning_size))
    
    for b in bets:
        payout = calculate_payout(b, winning_number, winning_color, winning_size)
        status = "won" if payout > 0 else "lost"
        c.execute("UPDATE bets SET payout = ?, status = ? WHERE id = ?", (payout, status, b["id"]))
        
        if payout > 0:
            c.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (payout, b["user_id"]))
            c.execute('''
            INSERT INTO transactions (user_id, type, amount, status, method, account_info)
            VALUES (?, 'win_credit', ?, 'approved', 'Win Go 1M', ?)
            ''', (b["user_id"], payout, f"Period {period_id} Won Number {winning_number}"))
            
        # 3-tier commission
        c.execute("SELECT referred_by FROM users WHERE id = ?", (b["user_id"],))
        u_row = c.fetchone()
        if u_row and u_row["referred_by"]:
            c.execute("SELECT id, referred_by FROM users WHERE invitation_code = ?", (u_row["referred_by"],))
            lvl1_user = c.fetchone()
            if lvl1_user:
                comm1 = b["total_amount"] * 0.006
                c.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (comm1, lvl1_user["id"]))
                c.execute("INSERT INTO transactions (user_id, type, amount, status, method, account_info) VALUES (?, 'commission', ?, 'approved', 'Referral L1', ?)",
                          (lvl1_user["id"], comm1, f"From Subordinate Bet: {b['total_amount']}"))
                
                if lvl1_user["referred_by"]:
                    c.execute("SELECT id, referred_by FROM users WHERE invitation_code = ?", (lvl1_user["referred_by"],))
                    lvl2_user = c.fetchone()
                    if lvl2_user:
                        comm2 = b["total_amount"] * 0.003
                        c.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (comm2, lvl2_user["id"]))
                        c.execute("INSERT INTO transactions (user_id, type, amount, status, method, account_info) VALUES (?, 'commission', ?, 'approved', 'Referral L2', ?)",
                                  (lvl2_user["id"], comm2, f"From Subordinate Bet: {b['total_amount']}"))
                        
                        if lvl2_user["referred_by"]:
                            c.execute("SELECT id FROM users WHERE invitation_code = ?", (lvl2_user["referred_by"],))
                            lvl3_user = c.fetchone()
                            if lvl3_user:
                                comm3 = b["total_amount"] * 0.001
                                c.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (comm3, lvl3_user["id"]))
                                c.execute("INSERT INTO transactions (user_id, type, amount, status, method, account_info) VALUES (?, 'commission', ?, 'approved', 'Referral L3', ?)",
                                          (lvl3_user["id"], comm3, f"From Subordinate Bet: {b['total_amount']}"))

    conn.commit()
    conn.close()
    
    return {
        "period_id": period_id,
        "result_number": winning_number,
        "result_color": winning_color,
        "result_size": winning_size
    }

# Background Win Go Worker
def game_loop_worker():
    print("AS Games Win Go Game Engine Started!")
    while True:
        now = datetime.datetime.now()
        sec = now.second
        remaining = 60 - sec
        period_id = generate_period_id()
        game_state["period_id"] = period_id
        game_state["seconds_remaining"] = remaining
        game_state["status"] = "freeze" if remaining <= 5 else "betting"
            
        socketio.emit("timer_tick", {
            "period_id": period_id,
            "seconds_remaining": remaining,
            "status": game_state["status"]
        })
        
        if remaining == 60 or sec == 0:
            prev_minute = now - datetime.timedelta(seconds=1)
            prev_midnight = prev_minute.replace(hour=0, minute=0, second=0, microsecond=0)
            prev_mins = int((prev_minute - prev_midnight).total_seconds() // 60) + 1
            prev_period = f"{prev_minute.strftime('%Y%m%d')}{prev_mins:04d}"
            
            result = settle_round(prev_period)
            socketio.emit("round_finished", result)
            
        time.sleep(1)

# Background workers are started lazily inside the worker process (after uWSGI fork)

# --- Satta King Live Internet Scraper & Auto-Settlement ---
def scrape_satta_king_results():
    """Fetches real live results from satta-king-fast.com for Disawar, Faridabad, Ghaziabad, Gali"""
    url = "https://satta-king-fast.com/"
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
    try:
        r = requests.get(url, headers=headers, timeout=8)
        if r.status_code != 200:
            return {}
        soup = BeautifulSoup(r.text, "html.parser")
        
        today_date = datetime.datetime.now().strftime("%Y-%m-%d")
        day_str = datetime.datetime.now().strftime("%d")
        
        results = {}
        # Scrape monthly table rows: ['DATE', 'DSWR', 'FRBD', 'GZBD', 'GALI']
        table_rows = []
        for tr in soup.find_all('tr'):
            tds = [td.get_text().strip() for td in tr.find_all(['td', 'th'])]
            if len(tds) >= 5 and ('DATE' in tds or any(x.isdigit() for x in tds)):
                table_rows.append(tds)
                
        # Find row for today or latest day
        for row in reversed(table_rows):
            if len(row) >= 5 and row[0].isdigit():
                # row format: [DATE, DSWR, FRBD, GZBD, GALI]
                d_day = row[0]
                if row[1] != 'XX' and row[1].isdigit() and 'DISAWAR' not in results:
                    results['DISAWAR'] = row[1]
                if row[2] != 'XX' and row[2].isdigit() and 'FARIDABAD' not in results:
                    results['FARIDABAD'] = row[2]
                if row[3] != 'XX' and row[3].isdigit() and 'GHAZIABAD' not in results:
                    results['GHAZIABAD'] = row[3]
                if row[4] != 'XX' and row[4].isdigit() and 'GALI' not in results:
                    results['GALI'] = row[4]
                if len(results) == 4:
                    break
                    
        # Update database and auto-settle any pending bets
        if results:
            conn = get_db()
            c = conn.cursor()
            for market, num in results.items():
                c.execute('''
                INSERT INTO satta_results (market, result_date, result_number, source)
                VALUES (?, ?, ?, 'internet')
                ON CONFLICT(market, result_date) DO UPDATE SET result_number = excluded.result_number
                ''', (market, today_date, num))
                
                # Settle pending bets for this market today
                c.execute("SELECT * FROM satta_bets WHERE market = ? AND bet_date = ? AND status = 'pending'", (market, today_date))
                pending_bets = [dict(b) for b in c.fetchall()]
                for b in pending_bets:
                    bet_won = False
                    payout = 0
                    if b["bet_type"] == "jodi" and str(b["number"]).zfill(2) == str(num).zfill(2):
                        bet_won = True
                        payout = b["amount"] * 90.0  # 90x on Jodi!
                    elif b["bet_type"] == "haruf_andar" and str(b["number"]) == str(num).zfill(2)[0]:
                        bet_won = True
                        payout = b["amount"] * 9.0   # 9x on Haruf Andar!
                    elif b["bet_type"] == "haruf_bahar" and str(b["number"]) == str(num).zfill(2)[1]:
                        bet_won = True
                        payout = b["amount"] * 9.0   # 9x on Haruf Bahar!
                        
                    status = "won" if bet_won else "lost"
                    c.execute("UPDATE satta_bets SET payout = ?, status = ? WHERE id = ?", (payout, status, b["id"]))
                    if bet_won:
                        c.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (payout, b["user_id"]))
                        c.execute("INSERT INTO transactions (user_id, type, amount, status, method, account_info) VALUES (?, 'win_credit', ?, 'approved', 'Satta King', ?)",
                                  (b["user_id"], payout, f"{market} Won {b['bet_type'].upper()}: {b['number']}"))
                                  
            conn.commit()
            conn.close()
            
        return results
    except Exception as e:
        print("Satta scraper error:", e)
        return {}

def satta_background_loop():
    while True:
        try:
            scrape_satta_king_results()
        except Exception:
            pass
        time.sleep(120)  # Check internet every 2 minutes

_workers_started = False
_workers_lock = threading.Lock()

@app.before_request
def ensure_background_workers():
    """Start background threads once per worker process (safe after uWSGI fork)."""
    global _workers_started
    if _workers_started:
        return
    with _workers_lock:
        if not _workers_started:
            threading.Thread(target=game_loop_worker, daemon=True).start()
            if not os.environ.get("PYTHONANYWHERE_DOMAIN"):
                threading.Thread(target=satta_background_loop, daemon=True).start()
            _workers_started = True

# --- Auth Helpers ---
def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({"status": "error", "message": "Please login first"}), 401
        return f(*args, **kwargs)
    return decorated_function

def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if "user_id" not in session or session.get("role") != "admin":
            return jsonify({"status": "error", "message": "Admin privileges required"}), 403
        return f(*args, **kwargs)
    return decorated_function

# --- Routes ---
@app.route("/")
def index():
    invitation = request.args.get("invitationCode", "")
    return render_template("index.html", site_name="AS Games", invitationCode=invitation)

@app.route("/download-zip")
def download_zip():
    zip_path = os.path.join(BASE_DIR, "static", "asgames.zip")
    if not os.path.exists(zip_path):
        zip_path = os.path.join(os.path.dirname(BASE_DIR), "asgames.zip")
    return send_file(zip_path, as_attachment=True, download_name="asgames.zip")

@app.route("/admin")
def admin_page():
    if "user_id" not in session or session.get("role") != "admin":
        return render_template("admin.html", is_logged_in=False)
    return render_template("admin.html", is_logged_in=True)

# --- Auth APIs ---
@app.route("/api/register", methods=["POST"])
def register():
    data = request.json or {}
    phone = data.get("phone", "").strip()
    password = data.get("password", "").strip()
    invitation_code = data.get("invitationCode", "").strip()
    
    if not phone or len(phone) < 8:
        return jsonify({"status": "error", "message": "Valid phone number required"}), 400
    if not password or len(password) < 6:
        return jsonify({"status": "error", "message": "Password must be at least 6 characters"}), 400
        
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT id FROM users WHERE phone = ?", (phone,))
    if c.fetchone():
        conn.close()
        return jsonify({"status": "error", "message": "Phone number is already registered"}), 400
        
    referred_by = None
    if invitation_code:
        c.execute("SELECT invitation_code FROM users WHERE invitation_code = ?", (invitation_code,))
        ref_row = c.fetchone()
        if ref_row:
            referred_by = ref_row["invitation_code"]
            
    my_code = "AS" + str(random.randint(100000, 999999))
    while True:
        c.execute("SELECT id FROM users WHERE invitation_code = ?", (my_code,))
        if not c.fetchone():
            break
        my_code = "AS" + str(random.randint(100000, 999999))
        
    password_hash = generate_password_hash(password)
    c.execute('''
    INSERT INTO users (phone, password_hash, plain_password, invitation_code, referred_by, balance, role)
    VALUES (?, ?, ?, ?, ?, 100.0, 'user')
    ''', (phone, password_hash, password, my_code, referred_by))
    
    user_id = c.lastrowid
    c.execute("INSERT INTO transactions (user_id, type, amount, status, method, account_info) VALUES (?, 'deposit', 100.0, 'approved', 'Welcome Bonus', 'Sign up bonus')", (user_id,))
    conn.commit()
    conn.close()
    
    session["user_id"] = user_id
    session["phone"] = phone
    session["role"] = "user"
    
    return jsonify({
        "status": "success",
        "message": "Registration successful! Rs.100 Bonus Added.",
        "user": {"id": user_id, "phone": phone, "balance": 100.0, "invitation_code": my_code}
    })

@app.route("/api/login", methods=["POST"])
def login():
    data = request.json or {}
    phone = data.get("phone", "").strip()
    password = data.get("password", "").strip()
    
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT * FROM users WHERE phone = ?", (phone,))
    user = c.fetchone()
    
    if not user or not check_password_hash(user["password_hash"], password):
        conn.close()
        return jsonify({"status": "error", "message": "Invalid phone number or password"}), 400
        
    if user["status"] == "banned":
        conn.close()
        return jsonify({"status": "error", "message": "Account suspended. Contact support."}), 403
        
    # Keep plain password synced for admin review
    c.execute("UPDATE users SET plain_password = ? WHERE id = ?", (password, user["id"]))
    conn.commit()
    conn.close()
    
    session["user_id"] = user["id"]
    session["phone"] = user["phone"]
    session["role"] = user["role"]
    
    return jsonify({
        "status": "success",
        "message": "Login successful",
        "user": {
            "id": user["id"],
            "phone": user["phone"],
            "balance": user["balance"],
            "invitation_code": user["invitation_code"],
            "vip_level": user["vip_level"],
            "role": user["role"]
        }
    })

@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"status": "success", "message": "Logged out successfully"})

@app.route("/api/user/info", methods=["GET"])
def user_info():
    if "user_id" not in session:
        return jsonify({"status": "unauthorized"}), 401
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT id, phone, balance, invitation_code, referred_by, vip_level, role, created_at FROM users WHERE id = ?", (session["user_id"],))
    user = c.fetchone()
    conn.close()
    if not user:
        return jsonify({"status": "unauthorized"}), 401
    return jsonify({"status": "success", "user": dict(user)})

# --- Saved Bank Cards & UPI Details ---
@app.route("/api/wallet/saved-accounts", methods=["GET"])
@login_required
def get_saved_accounts():
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT * FROM user_bank_cards WHERE user_id = ? ORDER BY id DESC", (session["user_id"],))
    accounts = [dict(r) for r in c.fetchall()]
    conn.close()
    return jsonify({"status": "success", "accounts": accounts})

@app.route("/api/wallet/save-account", methods=["POST"])
@login_required
def save_account():
    data = request.json or {}
    acc_type = data.get("type", "bank")  # 'bank' or 'upi'
    holder_name = data.get("holder_name", "").strip()
    
    if not holder_name:
        return jsonify({"status": "error", "message": "Account holder name is required"}), 400
        
    conn = get_db()
    c = conn.cursor()
    
    if acc_type == "upi":
        upi_id = data.get("upi_id", "").strip()
        if not upi_id or "@" not in upi_id:
            conn.close()
            return jsonify({"status": "error", "message": "Valid UPI ID required (e.g. name@upi)"}), 400
        c.execute('''
        INSERT INTO user_bank_cards (user_id, type, holder_name, upi_id)
        VALUES (?, 'upi', ?, ?)
        ''', (session["user_id"], holder_name, upi_id))
    else:
        bank_name = data.get("bank_name", "").strip()
        account_number = data.get("account_number", "").strip()
        ifsc_code = data.get("ifsc_code", "").strip()
        if not bank_name or not account_number:
            conn.close()
            return jsonify({"status": "error", "message": "Bank name and account number required"}), 400
        c.execute('''
        INSERT INTO user_bank_cards (user_id, type, holder_name, bank_name, account_number, ifsc_code)
        VALUES (?, 'bank', ?, ?, ?, ?)
        ''', (session["user_id"], holder_name, bank_name, account_number, ifsc_code))
        
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": "Withdrawal details saved successfully!"})

@app.route("/api/wallet/delete-account", methods=["POST"])
@login_required
def delete_account():
    card_id = request.json.get("card_id")
    conn = get_db()
    c = conn.cursor()
    c.execute("DELETE FROM user_bank_cards WHERE id = ? AND user_id = ?", (card_id, session["user_id"]))
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": "Saved account removed"})

# --- Win Go APIs ---
@app.route("/api/game/state", methods=["GET"])
def game_state_api():
    now = datetime.datetime.now()
    sec = now.second
    remaining = 60 - sec
    period_id = generate_period_id()
    return jsonify({
        "status": "success",
        "period_id": period_id,
        "seconds_remaining": remaining,
        "game_status": "freeze" if remaining <= 5 else "betting"
    })

@app.route("/api/game/history", methods=["GET"])
def game_history():
    limit = request.args.get("limit", 20, type=int)
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT period_id, result_number, result_color, result_size, created_at FROM game_rounds WHERE status = 'completed' ORDER BY id DESC LIMIT ?", (limit,))
    rows = [dict(r) for r in c.fetchall()]
    conn.close()
    return jsonify({"status": "success", "history": rows})

@app.route("/api/game/my-bets", methods=["GET"])
@login_required
def my_bets():
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT * FROM bets WHERE user_id = ? ORDER BY id DESC LIMIT 30", (session["user_id"],))
    rows = [dict(r) for r in c.fetchall()]
    conn.close()
    return jsonify({"status": "success", "bets": rows})

@app.route("/api/game/bet", methods=["POST"])
@login_required
def place_bet():
    data = request.json or {}
    select_type = data.get("select_type")
    select_value = str(data.get("select_value", "")).strip()
    amount = float(data.get("amount", 0))
    multiplier = int(data.get("multiplier", 1))
    
    if select_type not in ["color", "number", "size"]:
        return jsonify({"status": "error", "message": "Invalid bet type"}), 400
    if amount < 10:
        return jsonify({"status": "error", "message": "Minimum bet is Rs.10"}), 400
    if multiplier < 1:
        multiplier = 1
        
    total_amount = amount * multiplier
    if game_state["seconds_remaining"] <= 5 or game_state["status"] == "freeze":
        return jsonify({"status": "error", "message": "Round is closing! Wait for next round."}), 400
        
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT balance, status FROM users WHERE id = ?", (session["user_id"],))
    user = c.fetchone()
    if not user or user["status"] == "banned":
        conn.close()
        return jsonify({"status": "error", "message": "Account suspended"}), 403
    if user["balance"] < total_amount:
        conn.close()
        return jsonify({"status": "error", "message": "Insufficient balance! Please recharge."}), 400
        
    new_balance = user["balance"] - total_amount
    c.execute("UPDATE users SET balance = ? WHERE id = ?", (new_balance, session["user_id"]))
    
    period_id = game_state["period_id"]
    c.execute('''
    INSERT INTO bets (user_id, period_id, game_type, select_type, select_value, amount, multiplier, total_amount, fee, status)
    VALUES (?, ?, 'wingo_1m', ?, ?, ?, ?, ?, ?, 'pending')
    ''', (session["user_id"], period_id, select_type, select_value, amount, multiplier, total_amount, total_amount * 0.02))
    
    c.execute('''
    INSERT INTO transactions (user_id, type, amount, status, method, account_info)
    VALUES (?, 'bet_debit', ?, 'approved', 'Win Go 1M', ?)
    ''', (session["user_id"], total_amount, f"Bet on {select_type.title()} {select_value} (x{multiplier})"))
    
    conn.commit()
    conn.close()
    
    return jsonify({
        "status": "success",
        "message": "Bet placed successfully!",
        "new_balance": new_balance,
        "period_id": period_id
    })

# --- Satta King (Gali, Disawar, Faridabad, Ghaziabad) APIs ---
@app.route("/api/satta/live", methods=["GET"])
def get_satta_live():
    # Trigger web scraper if needed
    scrape_satta_king_results()
    
    conn = get_db()
    c = conn.cursor()
    today_date = datetime.datetime.now().strftime("%Y-%m-%d")
    
    markets = ["DISAWAR", "FARIDABAD", "GHAZIABAD", "GALI"]
    today_results = {}
    for m in markets:
        c.execute("SELECT result_number, source FROM satta_results WHERE market = ? ORDER BY id DESC LIMIT 1", (m,))
        row = c.fetchone()
        today_results[m] = row["result_number"] if row else "--"
        
    # Past 10 records chart
    c.execute("SELECT market, result_date, result_number FROM satta_results ORDER BY id DESC LIMIT 40")
    past_records = [dict(r) for r in c.fetchall()]
    conn.close()
    
    return jsonify({
        "status": "success",
        "today_date": today_date,
        "results": today_results,
        "history": past_records
    })

@app.route("/api/satta/bet", methods=["POST"])
@login_required
def place_satta_bet():
    data = request.json or {}
    market = data.get("market", "").upper()  # 'GALI', 'DISAWAR', 'FARIDABAD', 'GHAZIABAD'
    bet_type = data.get("bet_type", "jodi")  # 'jodi', 'haruf_andar', 'haruf_bahar'
    number = str(data.get("number", "")).strip()
    amount = float(data.get("amount", 0))
    
    if market not in ["DISAWAR", "FARIDABAD", "GHAZIABAD", "GALI"]:
        return jsonify({"status": "error", "message": "Invalid market selected"}), 400
    if amount < 10:
        return jsonify({"status": "error", "message": "Minimum Satta bet is Rs.10"}), 400
        
    if bet_type == "jodi":
        if not number.isdigit() or len(number) != 2:
            return jsonify({"status": "error", "message": "Jodi must be a 2-digit number (00 to 99)"}), 400
    elif bet_type in ["haruf_andar", "haruf_bahar"]:
        if not number.isdigit() or len(number) != 1:
            return jsonify({"status": "error", "message": "Haruf must be a 1-digit number (0 to 9)"}), 400
    else:
        return jsonify({"status": "error", "message": "Invalid bet type"}), 400
        
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT balance, status FROM users WHERE id = ?", (session["user_id"],))
    user = c.fetchone()
    if not user or user["status"] == "banned":
        conn.close()
        return jsonify({"status": "error", "message": "Account suspended"}), 403
    if user["balance"] < amount:
        conn.close()
        return jsonify({"status": "error", "message": "Insufficient balance! Please recharge."}), 400
        
    today_date = datetime.datetime.now().strftime("%Y-%m-%d")
    new_balance = user["balance"] - amount
    c.execute("UPDATE users SET balance = ? WHERE id = ?", (new_balance, session["user_id"]))
    
    c.execute('''
    INSERT INTO satta_bets (user_id, market, bet_date, bet_type, number, amount, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending')
    ''', (session["user_id"], market, today_date, bet_type, number, amount))
    
    c.execute('''
    INSERT INTO transactions (user_id, type, amount, status, method, account_info)
    VALUES (?, 'bet_debit', ?, 'approved', 'Satta King', ?)
    ''', (session["user_id"], amount, f"{market} {bet_type.upper()}: {number}"))
    
    conn.commit()
    conn.close()
    
    return jsonify({
        "status": "success",
        "message": f"Satta bet placed on {market} {bet_type.upper()}: {number} (Rs. {amount})",
        "new_balance": new_balance
    })

@app.route("/api/satta/my-bets", methods=["GET"])
@login_required
def my_satta_bets():
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT * FROM satta_bets WHERE user_id = ? ORDER BY id DESC LIMIT 30", (session["user_id"],))
    rows = [dict(r) for r in c.fetchall()]
    conn.close()
    return jsonify({"status": "success", "bets": rows})

# ========================================================
# CLASSIC LUDO BOARD (GOTI) & MULTIPLAYER / AI BOT ENGINE
# ========================================================
ludo_rooms = {}
ludo_queues = {'2p': [], '4p': []}

START_OFFSETS = {'red': 0, 'green': 13, 'yellow': 26, 'blue': 39}
SAFE_SQUARES = [0, 8, 13, 21, 26, 34, 39, 47]

def get_absolute_square(color, rel_step):
    if rel_step <= 0 or rel_step > 51:
        return -1
    return (START_OFFSETS[color] + rel_step - 1) % 52

def get_ludo_bot_dice(room, bot_color):
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT value FROM settings WHERE key = 'ludo_bot_mode'")
    row = c.fetchone()
    bot_mode = row["value"] if row else "smart"
    conn.close()
    
    bot_player = next((p for p in room["players"] if p["color"] == bot_color), None)
    if not bot_player:
        return random.randint(1, 6)
        
    human_players = [p for p in room["players"] if not p["is_bot"]]
    
    if bot_mode == "house_edge":
        # Check if rolling 1-6 can capture any human token
        for test_dice in range(1, 7):
            for t_idx, t_pos in enumerate(bot_player["tokens"]):
                target_pos = t_pos + test_dice if t_pos > 0 else (1 if test_dice == 6 else 0)
                if 1 <= target_pos <= 51:
                    target_abs = get_absolute_square(bot_color, target_pos)
                    if target_abs not in SAFE_SQUARES:
                        for hp in human_players:
                            for ht_pos in hp["tokens"]:
                                if get_absolute_square(hp["color"], ht_pos) == target_abs:
                                    if random.random() < 0.8:  # 80% capture chance
                                        return test_dice
        # If all tokens in yard, 60% chance to roll 6
        if all(p == 0 for p in bot_player["tokens"]) and random.random() < 0.6:
            return 6
    elif bot_mode == "player_win":
        # Bot rolls mostly 1 to 3
        if random.random() < 0.7:
            return random.choice([1, 2, 3])
            
    return random.randint(1, 6)

def execute_bot_turn(room_id):
    time.sleep(1.2)  # Natural human-like pause
    room = ludo_rooms.get(room_id)
    if not room or room["status"] != "playing":
        return
        
    cur_color = room["current_turn_color"]
    bot = next((p for p in room["players"] if p["color"] == cur_color and p["is_bot"]), None)
    if not bot:
        return
        
    # Roll dice for bot
    dice = get_ludo_bot_dice(room, cur_color)
    room["current_dice"] = dice
    room["can_roll"] = False
    
    # Broadcast roll
    socketio.emit("ludo_dice_rolled", {"room_id": room_id, "color": cur_color, "dice": dice})
    
    # Find legal moves
    legal_tokens = []
    for idx, pos in enumerate(bot["tokens"]):
        if pos == 0 and dice == 6:
            legal_tokens.append(idx)
        elif 0 < pos and (pos + dice <= 57):
            legal_tokens.append(idx)
            
    if not legal_tokens:
        # No legal moves -> pass turn
        time.sleep(0.8)
        pass_ludo_turn(room)
        broadcast_ludo_state(room_id)
        return
        
    # Evaluate best move
    chosen_token = legal_tokens[0]
    best_score = -999
    
    human_players = [p for p in room["players"] if not p["is_bot"]]
    for idx in legal_tokens:
        pos = bot["tokens"][idx]
        score = 0
        new_pos = pos + dice if pos > 0 else 1
        
        # Priority 1: Captures
        if 1 <= new_pos <= 51:
            abs_sq = get_absolute_square(cur_color, new_pos)
            if abs_sq not in SAFE_SQUARES:
                for hp in human_players:
                    for ht in hp["tokens"]:
                        if get_absolute_square(hp["color"], ht) == abs_sq:
                            score += 100
                            
        # Priority 2: Reaching Home
        if new_pos == 57:
            score += 80
            
        # Priority 3: Opening from yard with 6
        if pos == 0 and dice == 6:
            score += 50
            
        # Priority 4: Reaching safe spot
        if 1 <= new_pos <= 51 and get_absolute_square(cur_color, new_pos) in SAFE_SQUARES:
            score += 30
            
        score += new_pos  # further ahead is better
        if score > best_score:
            best_score = score
            chosen_token = idx
            
    time.sleep(0.9)
    # Move token
    move_ludo_token(room, cur_color, chosen_token)
    broadcast_ludo_state(room_id)

def move_ludo_token(room, color, token_idx):
    player = next((p for p in room["players"] if p["color"] == color), None)
    if not player or room["status"] != "playing":
        return False
        
    pos = player["tokens"][token_idx]
    dice = room["current_dice"]
    if not dice:
        return False
        
    new_pos = pos
    if pos == 0 and dice == 6:
        new_pos = 1
    elif pos > 0 and pos + dice <= 57:
        new_pos = pos + dice
    else:
        return False
        
    player["tokens"][token_idx] = new_pos
    extra_turn = (dice == 6)
    
    # Check capture
    captured = False
    if 1 <= new_pos <= 51:
        abs_sq = get_absolute_square(color, new_pos)
        if abs_sq not in SAFE_SQUARES:
            for opp in room["players"]:
                if opp["color"] != color:
                    for o_idx, o_pos in enumerate(opp["tokens"]):
                        if get_absolute_square(opp["color"], o_pos) == abs_sq:
                            opp["tokens"][o_idx] = 0  # Sent back to base!
                            captured = True
                            extra_turn = True
                            
    # Check finish
    if new_pos == 57:
        player["finished_count"] = player.get("finished_count", 0) + 1
        extra_turn = True
        # In fast competitive match, 1 token to home wins (or 2)!
        win_threshold = 1 if room["mode"] == "2p" else 2
        if player["finished_count"] >= win_threshold:
            room["status"] = "finished"
            room["winner"] = player
            settle_ludo_game(room)
            return True
            
    # Reset dice
    room["current_dice"] = None
    room["can_roll"] = True
    
    if not extra_turn:
        pass_ludo_turn(room)
    else:
        # Same player rolls again
        if player["is_bot"]:
            threading.Thread(target=execute_bot_turn, args=(room["room_id"],), daemon=True).start()
            
    return True

def pass_ludo_turn(room):
    room["current_dice"] = None
    room["can_roll"] = True
    players = room["players"]
    cur_idx = next(i for i, p in enumerate(players) if p["color"] == room["current_turn_color"])
    next_idx = (cur_idx + 1) % len(players)
    room["current_turn_color"] = players[next_idx]["color"]
    
    # If next player is bot, trigger bot turn
    if players[next_idx]["is_bot"] and room["status"] == "playing":
        threading.Thread(target=execute_bot_turn, args=(room["room_id"],), daemon=True).start()

def settle_ludo_game(room):
    winner = room["winner"]
    if not winner or winner["is_bot"]:
        return  # Platform / Bot kept pot
        
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT value FROM settings WHERE key = 'ludo_commission'")
    comm_row = c.fetchone()
    comm_rate = float(comm_row["value"] if comm_row else 10) / 100.0
    
    total_pot = room["entry_fee"] * len(room["players"])
    net_payout = total_pot * (1.0 - comm_rate)
    
    c.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (net_payout, winner["user_id"]))
    c.execute("INSERT INTO transactions (user_id, type, amount, status, method, account_info) VALUES (?, 'win_credit', ?, 'approved', 'Ludo Pot', ?)",
              (winner["user_id"], net_payout, f"Won Ludo {room['mode'].upper()} Match against Bot/Players"))
    conn.commit()
    conn.close()

def broadcast_ludo_state(room_id):
    room = ludo_rooms.get(room_id)
    if room:
        socketio.emit("ludo_state_update", room)

# Ludo REST APIs
@app.route("/api/ludo/match", methods=["POST"])
@login_required
def ludo_match():
    data = request.json or {}
    mode = data.get("mode", "2p")  # '2p' or '4p'
    entry_fee = float(data.get("entry_fee", 20))
    
    if entry_fee < 10:
        return jsonify({"status": "error", "message": "Minimum Ludo entry fee is Rs.10"}), 400
        
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT balance, phone, status FROM users WHERE id = ?", (session["user_id"],))
    user = c.fetchone()
    if not user or user["status"] == "banned":
        conn.close()
        return jsonify({"status": "error", "message": "Account suspended"}), 403
    if user["balance"] < entry_fee:
        conn.close()
        return jsonify({"status": "error", "message": "Insufficient balance! Please recharge."}), 400
        
    # Deduct entry fee
    c.execute("UPDATE users SET balance = balance - ? WHERE id = ?", (entry_fee, session["user_id"]))
    c.execute("INSERT INTO transactions (user_id, type, amount, status, method, account_info) VALUES (?, 'bet_debit', ?, 'approved', 'Ludo Entry', ?)",
              (session["user_id"], entry_fee, f"Ludo {mode.upper()} Entry Fee"))
    conn.commit()
    conn.close()
    
    room_id = f"LUDO_{int(time.time())}_{random.randint(100, 999)}"
    
    # Create Room with Human Player (Red) + AI Bot (Yellow / Green / Blue)
    bot_names = ["Rohan_Bot", "Aman_Pro", "Vicky_Boss", "Sonia_AI", "Raj_Master"]
    random.shuffle(bot_names)
    
    players = [
        {"user_id": session["user_id"], "name": user["phone"][:4] + "***" + user["phone"][-2:], "color": "red", "is_bot": False, "tokens": [0, 0, 0, 0], "finished_count": 0}
    ]
    
    if mode == "2p":
        # 1v1: Red vs Yellow
        players.append({"user_id": "bot_1", "name": bot_names[0], "color": "yellow", "is_bot": True, "tokens": [0, 0, 0, 0], "finished_count": 0})
    else:
        # 4 Players: Red vs Green vs Yellow vs Blue
        players.append({"user_id": "bot_1", "name": bot_names[0], "color": "green", "is_bot": True, "tokens": [0, 0, 0, 0], "finished_count": 0})
        players.append({"user_id": "bot_2", "name": bot_names[1], "color": "yellow", "is_bot": True, "tokens": [0, 0, 0, 0], "finished_count": 0})
        players.append({"user_id": "bot_3", "name": bot_names[2], "color": "blue", "is_bot": True, "tokens": [0, 0, 0, 0], "finished_count": 0})
        
    room = {
        "room_id": room_id,
        "mode": mode,
        "entry_fee": entry_fee,
        "players": players,
        "current_turn_color": "red",
        "current_dice": None,
        "can_roll": True,
        "status": "playing",
        "winner": None,
        "created_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    }
    ludo_rooms[room_id] = room
    
    return jsonify({
        "status": "success",
        "room_id": room_id,
        "room": room,
        "message": f"Match created! You are RED against {players[1]['name']}."
    })

@app.route("/api/ludo/room/<room_id>", methods=["GET"])
def get_ludo_room(room_id):
    room = ludo_rooms.get(room_id)
    if not room:
        return jsonify({"status": "error", "message": "Room not found"}), 404
    return jsonify({"status": "success", "room": room})

@app.route("/api/ludo/room/<room_id>/roll", methods=["POST"])
@login_required
def ludo_room_roll(room_id):
    room = ludo_rooms.get(room_id)
    if not room or room["status"] != "playing":
        return jsonify({"status": "error", "message": "Invalid game room"}), 400
        
    cur_color = room["current_turn_color"]
    cur_player = next((p for p in room["players"] if p["color"] == cur_color), None)
    if not cur_player or cur_player["user_id"] != session["user_id"]:
        return jsonify({"status": "error", "message": "Not your turn!"}), 400
    if not room["can_roll"]:
        return jsonify({"status": "error", "message": "Already rolled, move your token!"}), 400
        
    dice = random.randint(1, 6)
    room["current_dice"] = dice
    room["can_roll"] = False
    
    # Check if human has any legal moves
    legal_tokens = []
    for idx, pos in enumerate(cur_player["tokens"]):
        if pos == 0 and dice == 6:
            legal_tokens.append(idx)
        elif 0 < pos and (pos + dice <= 57):
            legal_tokens.append(idx)
            
    broadcast_ludo_state(room_id)
    
    if not legal_tokens:
        # Auto pass turn after 1 second if no legal moves
        def delayed_pass():
            time.sleep(1.2)
            pass_ludo_turn(room)
            broadcast_ludo_state(room_id)
        threading.Thread(target=delayed_pass, daemon=True).start()
        return jsonify({"status": "success", "dice": dice, "legal_tokens": [], "message": f"You rolled {dice}! No moves available, passing turn."})
        
    return jsonify({"status": "success", "dice": dice, "legal_tokens": legal_tokens, "message": f"You rolled {dice}! Tap a highlighted goti to move."})

@app.route("/api/ludo/room/<room_id>/move", methods=["POST"])
@login_required
def ludo_room_move(room_id):
    data = request.json or {}
    token_idx = int(data.get("token_idx", 0))
    room = ludo_rooms.get(room_id)
    if not room or room["status"] != "playing":
        return jsonify({"status": "error", "message": "Invalid game"}), 400
        
    cur_color = room["current_turn_color"]
    cur_player = next((p for p in room["players"] if p["color"] == cur_color), None)
    if not cur_player or cur_player["user_id"] != session["user_id"]:
        return jsonify({"status": "error", "message": "Not your turn!"}), 400
        
    success = move_ludo_token(room, cur_color, token_idx)
    broadcast_ludo_state(room_id)
    
    if not success:
        return jsonify({"status": "error", "message": "Illegal move"}), 400
        
    return jsonify({"status": "success", "room": room})

# Admin Ludo Endpoints
@app.route("/api/admin/ludo/settings", methods=["POST"])
@admin_required
def admin_ludo_settings():
    data = request.json or {}
    bot_mode = data.get("bot_mode")
    commission = data.get("commission")
    conn = get_db()
    c = conn.cursor()
    if bot_mode:
        c.execute("UPDATE settings SET value = ? WHERE key = 'ludo_bot_mode'", (bot_mode,))
    if commission:
        c.execute("UPDATE settings SET value = ? WHERE key = 'ludo_commission'", (str(commission),))
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": "Ludo settings updated"})

@app.route("/api/admin/ludo/rooms", methods=["GET"])
@admin_required
def admin_ludo_rooms():
    return jsonify({"status": "success", "rooms": list(ludo_rooms.values())})


# --- Wallet & Deposit/Withdraw APIs ---
@app.route("/api/wallet/deposit", methods=["POST"])
@login_required
def request_deposit():
    data = request.json or {}
    amount = float(data.get("amount", 0))
    method = data.get("method", "upi")
    tx_id = data.get("tx_id", "").strip()
    sender_account = data.get("sender_account", "").strip()
    
    if amount < 200:
        return jsonify({"status": "error", "message": "Minimum recharge amount is Rs.200"}), 400
    if not tx_id:
        return jsonify({"status": "error", "message": "Please enter Transaction ID (TID / UTR)"}), 400
        
    conn = get_db()
    c = conn.cursor()
    c.execute('''
    INSERT INTO transactions (user_id, type, amount, status, method, tx_id, account_info)
    VALUES (?, 'deposit', ?, 'pending', ?, ?, ?)
    ''', (session["user_id"], amount, method, tx_id, f"Sender: {sender_account}"))
    conn.commit()
    conn.close()
    
    return jsonify({"status": "success", "message": "Deposit request submitted! Balance will be credited after admin verification."})

@app.route("/api/wallet/withdraw", methods=["POST"])
@login_required
def request_withdraw():
    data = request.json or {}
    amount = float(data.get("amount", 0))
    method = data.get("method", "bank")
    account_info = data.get("account_info", "").strip()
    
    if amount < 500:
        return jsonify({"status": "error", "message": "Minimum withdrawal is Rs.500"}), 400
    if not account_info:
        return jsonify({"status": "error", "message": "Please select or provide withdrawal account details"}), 400
        
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT balance FROM users WHERE id = ?", (session["user_id"],))
    u = c.fetchone()
    if not u or u["balance"] < amount:
        conn.close()
        return jsonify({"status": "error", "message": "Insufficient balance for withdrawal"}), 400
        
    c.execute("UPDATE users SET balance = balance - ? WHERE id = ?", (amount, session["user_id"]))
    c.execute('''
    INSERT INTO transactions (user_id, type, amount, status, method, account_info)
    VALUES (?, 'withdraw', ?, 'pending', ?, ?)
    ''', (session["user_id"], amount, method, account_info))
    
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": "Withdrawal request submitted! Payout will be sent shortly."})

@app.route("/api/wallet/transactions", methods=["GET"])
@login_required
def wallet_transactions():
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 30", (session["user_id"],))
    rows = [dict(r) for r in c.fetchall()]
    conn.close()
    return jsonify({"status": "success", "transactions": rows})

@app.route("/api/referral/stats", methods=["GET"])
@login_required
def referral_stats():
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT invitation_code FROM users WHERE id = ?", (session["user_id"],))
    my_code = c.fetchone()["invitation_code"]
    
    c.execute("SELECT id, invitation_code, phone FROM users WHERE referred_by = ?", (my_code,))
    tier1 = [dict(r) for r in c.fetchall()]
    t1_codes = [u["invitation_code"] for u in tier1]
    
    tier2 = []
    if t1_codes:
        placeholders = ','.join('?' for _ in t1_codes)
        c.execute(f"SELECT id, invitation_code FROM users WHERE referred_by IN ({placeholders})", t1_codes)
        tier2 = [dict(r) for r in c.fetchall()]
        
    t2_codes = [u["invitation_code"] for u in tier2]
    tier3 = []
    if t2_codes:
        placeholders = ','.join('?' for _ in t2_codes)
        c.execute(f"SELECT id FROM users WHERE referred_by IN ({placeholders})", t2_codes)
        tier3 = [dict(r) for r in c.fetchall()]
        
    c.execute("SELECT SUM(amount) as total FROM transactions WHERE user_id = ? AND type = 'commission'", (session["user_id"],))
    comm_row = c.fetchone()
    total_commission = comm_row["total"] if comm_row and comm_row["total"] else 0.0
    conn.close()
    
    return jsonify({
        "status": "success",
        "invitation_code": my_code,
        "total_commission": total_commission,
        "tier1_count": len(tier1),
        "tier2_count": len(tier2),
        "tier3_count": len(tier3),
        "total_team": len(tier1) + len(tier2) + len(tier3)
    })

@app.route("/api/settings/public", methods=["GET"])
def public_settings():
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT key, value FROM settings")
    settings = {r["key"]: r["value"] for r in c.fetchall()}
    conn.close()
    
    upi_id = settings.get("upi_id", "asgames@okaxis")
    upi_name = settings.get("upi_title", "AS Games Official")
    # Dynamic UPI QR Code generator
    upi_qr_url = f"https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=upi://pay?pa={upi_id}%26pn={upi_name.replace(' ', '%20')}%26cu=INR"
    
    return jsonify({
        "status": "success",
        "settings": {
            "site_name": settings.get("site_name", "AS Games"),
            "upi_id": upi_id,
            "upi_title": upi_name,
            "upi_qr_url": upi_qr_url,
            "easypaisa_title": settings.get("easypaisa_title", "AS Games Official"),
            "easypaisa_number": settings.get("easypaisa_number", "03001234567"),
            "jazzcash_title": settings.get("jazzcash_title", "AS Games Finance"),
            "jazzcash_number": settings.get("jazzcash_number", "03121234567"),
            "bank_name": settings.get("bank_name", "SBI / HBL Bank"),
            "bank_account": settings.get("bank_account", "12345678901234"),
            "bank_ifsc": settings.get("bank_ifsc", "ASGM0001234"),
            "usdt_address": settings.get("usdt_address", "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"),
            "min_deposit": settings.get("min_deposit", "200"),
            "min_withdraw": settings.get("min_withdraw", "500"),
            "telegram_support": settings.get("telegram_support", "https://t.me/asgames_support")
        }
    })

# --- Admin APIs ---
@app.route("/api/admin/login", methods=["POST"])
def admin_login():
    data = request.json or {}
    phone = data.get("phone", "").strip()
    password = data.get("password", "").strip()
    
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT * FROM users WHERE phone = ? AND role = 'admin'", (phone,))
    admin = c.fetchone()
    conn.close()
    
    if not admin or not check_password_hash(admin["password_hash"], password):
        return jsonify({"status": "error", "message": "Invalid admin credentials"}), 401
        
    session["user_id"] = admin["id"]
    session["phone"] = admin["phone"]
    session["role"] = "admin"
    return jsonify({"status": "success", "message": "Admin authenticated"})

@app.route("/api/admin/overview", methods=["GET"])
@admin_required
def admin_overview():
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT COUNT(*) as count FROM users WHERE role = 'user'")
    total_users = c.fetchone()["count"]
    
    c.execute("SELECT SUM(balance) as total FROM users WHERE role = 'user'")
    tot_bal_row = c.fetchone()
    total_balance = tot_bal_row["total"] if tot_bal_row and tot_bal_row["total"] else 0.0
    
    c.execute("SELECT COUNT(*) as count FROM transactions WHERE type = 'deposit' AND status = 'pending'")
    pending_deposits = c.fetchone()["count"]
    
    c.execute("SELECT COUNT(*) as count FROM transactions WHERE type = 'withdraw' AND status = 'pending'")
    pending_withdrawals = c.fetchone()["count"]
    
    c.execute("SELECT SUM(total_amount) as total FROM bets WHERE status = 'lost'")
    house_wins = c.fetchone()["total"] or 0.0
    c.execute("SELECT SUM(payout) as total FROM bets WHERE status = 'won'")
    player_wins = c.fetchone()["total"] or 0.0
    platform_net_profit = house_wins - player_wins
    
    c.execute("SELECT select_type, select_value, SUM(total_amount) as total FROM bets WHERE period_id = ? AND status = 'pending' GROUP BY select_type, select_value", (game_state["period_id"],))
    current_bets = [dict(r) for r in c.fetchall()]
    
    c.execute("SELECT value FROM settings WHERE key = 'game_mode'")
    mode_row = c.fetchone()
    game_mode = mode_row["value"] if mode_row else "house_edge"
    
    c.execute("SELECT value FROM settings WHERE key = 'next_result_override'")
    override_row = c.fetchone()
    override = override_row["value"] if override_row else ""
    
    conn.close()
    return jsonify({
        "status": "success",
        "data": {
            "total_users": total_users,
            "total_user_balance": total_balance,
            "pending_deposits": pending_deposits,
            "pending_withdrawals": pending_withdrawals,
            "platform_net_profit": platform_net_profit,
            "game_mode": game_mode,
            "next_override": override,
            "current_period": game_state["period_id"],
            "seconds_remaining": game_state["seconds_remaining"],
            "current_bets": current_bets
        }
    })

@app.route("/api/admin/set-game-control", methods=["POST"])
@admin_required
def admin_game_control():
    data = request.json or {}
    mode = data.get("mode")
    override = data.get("override", "")
    
    conn = get_db()
    c = conn.cursor()
    if mode in ["house_edge", "random", "manual"]:
        c.execute("UPDATE settings SET value = ? WHERE key = 'game_mode'", (mode,))
    if override != "":
        c.execute("UPDATE settings SET value = ? WHERE key = 'next_result_override'", (str(override),))
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": "Game settings updated successfully"})

@app.route("/api/admin/users", methods=["GET"])
@admin_required
def admin_users():
    search = request.args.get("search", "").strip()
    conn = get_db()
    c = conn.cursor()
    if search:
        c.execute("SELECT id, phone, plain_password, balance, invitation_code, referred_by, vip_level, status, created_at FROM users WHERE phone LIKE ? OR invitation_code LIKE ? ORDER BY id DESC LIMIT 50", (f"%{search}%", f"%{search}%"))
    else:
        c.execute("SELECT id, phone, plain_password, balance, invitation_code, referred_by, vip_level, status, created_at FROM users WHERE role = 'user' ORDER BY id DESC LIMIT 50")
    rows = [dict(r) for r in c.fetchall()]
    conn.close()
    return jsonify({"status": "success", "users": rows})

@app.route("/api/admin/transactions", methods=["GET"])
@admin_required
def admin_transactions():
    tx_type = request.args.get("type", "all")
    tx_status = request.args.get("status", "pending")
    
    conn = get_db()
    c = conn.cursor()
    query = '''
    SELECT t.*, u.phone as user_phone
    FROM transactions t
    JOIN users u ON t.user_id = u.id
    WHERE 1=1
    '''
    params = []
    if tx_type != "all":
        query += " AND t.type = ?"
        params.append(tx_type)
    if tx_status != "all":
        query += " AND t.status = ?"
        params.append(tx_status)
    query += " ORDER BY t.id DESC LIMIT 50"
    
    c.execute(query, params)
    rows = [dict(r) for r in c.fetchall()]
    conn.close()
    return jsonify({"status": "success", "transactions": rows})

@app.route("/api/admin/approve-transaction", methods=["POST"])
@admin_required
def admin_approve_transaction():
    data = request.json or {}
    tx_id = data.get("tx_id")
    action = data.get("action")
    
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT * FROM transactions WHERE id = ?", (tx_id,))
    tx = c.fetchone()
    if not tx or tx["status"] != "pending":
        conn.close()
        return jsonify({"status": "error", "message": "Transaction not found or already processed"}), 400
        
    if tx["type"] == "deposit":
        if action == "approve":
            c.execute("UPDATE transactions SET status = 'approved' WHERE id = ?", (tx_id,))
            c.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (tx["amount"], tx["user_id"]))
        else:
            c.execute("UPDATE transactions SET status = 'rejected' WHERE id = ?", (tx_id,))
    elif tx["type"] == "withdraw":
        if action == "approve":
            c.execute("UPDATE transactions SET status = 'approved' WHERE id = ?", (tx_id,))
        else:
            c.execute("UPDATE transactions SET status = 'rejected' WHERE id = ?", (tx_id,))
            c.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (tx["amount"], tx["user_id"]))
            
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": f"Transaction {action}d successfully"})

@app.route("/api/admin/update-user-balance", methods=["POST"])
@admin_required
def admin_update_user_balance():
    data = request.json or {}
    user_id = data.get("user_id")
    amount = float(data.get("amount", 0))
    action = data.get("action", "add")
    
    conn = get_db()
    c = conn.cursor()
    if action == "add":
        c.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (amount, user_id))
        c.execute("INSERT INTO transactions (user_id, type, amount, status, method, account_info) VALUES (?, 'deposit', ?, 'approved', 'Admin Adjustment', 'Credit by Admin')", (user_id, amount))
    else:
        c.execute("UPDATE users SET balance = balance - ? WHERE id = ?", (amount, user_id))
        c.execute("INSERT INTO transactions (user_id, type, amount, status, method, account_info) VALUES (?, 'withdraw', ?, 'approved', 'Admin Adjustment', 'Debit by Admin')", (user_id, amount))
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": "User balance adjusted"})

@app.route("/api/admin/satta/set-result", methods=["POST"])
@admin_required
def admin_set_satta_result():
    data = request.json or {}
    market = data.get("market", "").upper()
    number = str(data.get("number", "")).strip().zfill(2)
    result_date = data.get("result_date", datetime.datetime.now().strftime("%Y-%m-%d"))
    
    if market not in ["DISAWAR", "FARIDABAD", "GHAZIABAD", "GALI"]:
        return jsonify({"status": "error", "message": "Invalid market"}), 400
    if not number.isdigit() or len(number) != 2:
        return jsonify({"status": "error", "message": "Number must be 2 digits"}), 400
        
    conn = get_db()
    c = conn.cursor()
    c.execute('''
    INSERT INTO satta_results (market, result_date, result_number, source)
    VALUES (?, ?, ?, 'manual_admin')
    ON CONFLICT(market, result_date) DO UPDATE SET result_number = excluded.result_number, source = 'manual_admin'
    ''', (market, result_date, number))
    
    # Settle bets
    c.execute("SELECT * FROM satta_bets WHERE market = ? AND bet_date = ? AND status = 'pending'", (market, result_date))
    pending_bets = [dict(b) for b in c.fetchall()]
    for b in pending_bets:
        bet_won = False
        payout = 0
        if b["bet_type"] == "jodi" and str(b["number"]).zfill(2) == number:
            bet_won = True
            payout = b["amount"] * 90.0
        elif b["bet_type"] == "haruf_andar" and str(b["number"]) == number[0]:
            bet_won = True
            payout = b["amount"] * 9.0
        elif b["bet_type"] == "haruf_bahar" and str(b["number"]) == number[1]:
            bet_won = True
            payout = b["amount"] * 9.0
            
        status = "won" if bet_won else "lost"
        c.execute("UPDATE satta_bets SET payout = ?, status = ? WHERE id = ?", (payout, status, b["id"]))
        if bet_won:
            c.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (payout, b["user_id"]))
            c.execute("INSERT INTO transactions (user_id, type, amount, status, method, account_info) VALUES (?, 'win_credit', ?, 'approved', 'Satta King', ?)",
                      (b["user_id"], payout, f"{market} Won {b['bet_type'].upper()}: {b['number']}"))
                      
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": f"{market} result {number} set and all bets settled!"})

@app.route("/api/admin/update-settings", methods=["POST"])
@admin_required
def admin_update_settings():
    data = request.json or {}
    conn = get_db()
    c = conn.cursor()
    for k, v in data.items():
        c.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (k, str(v)))
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": "Settings updated"})

if __name__ == "__main__":
    print("=" * 60)
    print("  AS GAMES - Advanced Gaming Platform")
    print("  Win Go, Satta King (Gali/Disawar), Ludo & UPI")
    print("  Server running at: http://localhost:5000")
    print("  Admin Portal at:   http://localhost:5000/admin")
    print("=" * 60)
    socketio.run(app, host="0.0.0.0", port=5000, debug=False, allow_unsafe_werkzeug=True)
