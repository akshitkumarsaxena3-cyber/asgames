# AS GAMES - 91Club / 51Game Clone Gaming Platform

**AS Games** is a production-ready, full-stack Color Prediction and Lottery Gaming Web Application designed specifically to match the look, feel, and mechanics of popular platforms like **51Game, 91Club, BDG Game, Daman Games, and Tiranga**.

---

## 🌟 Key Features

### 1. Player Experience (Mobile-First PWA)
- **Luxury Obsidian & Gold Styling:** Exact 51game / 91club theme, smooth tabs, responsive mobile viewport frame on desktop.
- **Real-Time Win Go 1-Minute Game:**
  - Live synchronized WebSocket countdown timer (`00:59` to `00:00`).
  - **Betting Freeze Overlay:** Last 5 seconds lock screen preventing late bets.
  - **Bet Options:** Colors (Green 2x/1.5x, Violet 4.5x, Red 2x/1.5x), Numbers (0 to 9 with 9x multiplier), Big/Small (2x).
  - **Interactive Bet Slip:** Amount chips (10, 50, 100, 500, 1000) and Multiplier stepper (X1, X5, X10, X20, X50, X100).
  - **Live Game History & Trend Chart:** Color dots, ball numbers, and visual number trajectory chart.
  - **Confetti Victory Celebrations:** Animated popups when winning a round.
- **Wallet & Transactions:**
  - Fast Recharge / Deposit with **Easypaisa, JazzCash, USDT TRC20, and Bank Transfer**.
  - Fast Withdrawal request system with automatic balance hold.
  - Complete transaction ledger (Deposits, Withdrawals, Bets, Wins, Commissions).
- **3-Tier Agency & Promotion System:**
  - Unique Invitation Codes (`ASxxxxxx`) and 1-Click Referral Link copy.
  - **Tier 1:** 0.6% perpetual bet commission.
  - **Tier 2:** 0.3% perpetual bet commission.
  - **Tier 3:** 0.1% perpetual bet commission.
  - Automated upline commission distribution upon round settlement!

### 2. Super Admin Control Center (`/admin`)
- **Live Game Command Center:**
  - View current round Period ID, live countdown, and live wager amounts per color/number.
  - **Manual Outcome Override:** 1-Click force winning number (0 to 9) for next round!
  - **Smart House-Edge Mode:** Automatically tests every outcome and chooses the least-paying number to guarantee platform profit.
  - **Fair Random RNG Mode:** Pure unbiased random generation.
- **Finance Approval Queue:**
  - **Pending Deposits:** Verify TID and sender phone -> 1-Click "Approve" (auto-credits user balance) or "Reject".
  - **Pending Withdrawals:** Verify payout details -> 1-Click "Paid & Approve" or "Refund & Reject" (restores user balance).
- **Player Database Manager:**
  - Search by phone or invitation code.
  - View real-time player balance, VIP level, referral tree.
  - Adjust player balance (+/- PKR) or ban/unban with 1 click.
- **Payment & Gateway Settings:**
  - Edit Easypaisa, JazzCash, USDT wallet address, and Telegram Support links live without restarting the server.

---

## 🚀 Quick Start (Local Run)

### Method 1: Double-Click
Simply double-click `run.bat` inside the `asgames` folder on your desktop.

### Method 2: Terminal
```powershell
cd c:\Users\HP\Desktop\asgames
python server.py
```

- **Player Web App:** [http://localhost:5000](http://localhost:5000)
- **Admin Control Center:** [http://localhost:5000/admin](http://localhost:5000/admin)
- **Default Master Admin Credentials:**
  - **Username / Phone:** `admin`
  - **Password:** `admin123456`

---

## 🌐 Production VPS Deployment Guide (Ubuntu / Linux)

To take AS Games live on a domain (e.g., `https://asgames.com`):

1. **Upload Files:** Copy `asgames` folder to your Ubuntu server: `/var/www/asgames`
2. **Install Python & Dependencies:**
   ```bash
   sudo apt update
   sudo apt install python3 python3-pip python3-venv nginx -y
   python3 -m venv venv
   source venv/bin/activate
   pip install -r requirements.txt gunicorn eventlet
   ```
3. **Run with Systemd Service:**
   Create `/etc/systemd/system/asgames.service`:
   ```ini
   [Unit]
   Description=AS Games Platform
   After=network.target

   [Service]
   User=www-data
   WorkingDirectory=/var/www/asgames
   ExecStart=/var/www/asgames/venv/bin/gunicorn --worker-class eventlet -w 1 --bind 127.0.0.1:5000 server:app
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```
   Start service:
   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now asgames
   ```
4. **Nginx Reverse Proxy with SSL (Cloudflare):**
   Configure Nginx with WebSocket support (`Upgrade` and `Connection` headers) for seamless real-time timer sync.
