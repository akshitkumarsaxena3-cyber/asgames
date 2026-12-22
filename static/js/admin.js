// ========================================================
// AS GAMES - Super Admin Dashboard Controller
// Users Passwords, Satta King Control, UPI & Payouts
// ========================================================

let adminSocket = null;
let currentAdminTab = 'overview';

document.addEventListener('DOMContentLoaded', () => {
    initAdminSocket();
    loadOverview();
    setInterval(() => {
        if (currentAdminTab === 'overview' || currentAdminTab === 'game') {
            loadOverview();
        }
    }, 5000);
});

function initAdminSocket() {
    adminSocket = io();
    adminSocket.on('timer_tick', (data) => {
        const ovPeriod = document.getElementById('ov-period-id');
        const ovCountdown = document.getElementById('ov-countdown');
        if (ovPeriod) ovPeriod.textContent = data.period_id;
        if (ovCountdown) {
            const sec = data.seconds_remaining;
            ovCountdown.textContent = `00:${sec < 10 ? '0' + sec : sec}`;
        }
    });
}

function switchAdminTab(tab) {
    currentAdminTab = tab;
    document.querySelectorAll('.s-nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));

    const btn = document.querySelector(`.s-nav-btn[data-tab="${tab}"]`);
    const tabEl = document.getElementById(`atab-${tab}`);
    if (btn) btn.classList.add('active');
    if (tabEl) tabEl.classList.add('active');

    const titles = {
        'overview': 'Platform Overview',
        'game': 'Win Go Game Controller',
        'satta': 'Satta King (Gali / Disawar) Control Room',
        'ludo': 'Classic Ludo Board & AI Bot Control',
        'deposits': 'Deposit Requests Approval Queue',
        'withdrawals': 'Withdrawal Requests Approval Queue',
        'users': 'Player Database & Passwords',
        'settings': 'Payment, UPI & Gateway Settings'
    };
    document.getElementById('section-title').textContent = titles[tab] || 'Admin Center';

    if (tab === 'deposits') loadDeposits();
    else if (tab === 'withdrawals') loadWithdrawals();
    else if (tab === 'users') loadUsers();
    else if (tab === 'settings') loadSettings();
    else if (tab === 'satta') loadAdminSatta();
    else if (tab === 'ludo') loadAdminLudo();
    else if (tab === 'game') loadOverview();
}

// Admin Authentication
async function submitAdminLogin() {
    const phone = document.getElementById('admin-username').value.trim();
    const password = document.getElementById('admin-password').value.trim();

    try {
        const res = await fetch('/api/admin/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone, password })
        });
        const data = await res.json();
        if (data.status === 'success') {
            document.getElementById('admin-login-screen').style.display = 'none';
            document.getElementById('admin-dashboard-screen').style.display = 'flex';
            loadOverview();
        } else {
            alert(data.message || 'Login failed');
        }
    } catch (e) {
        alert('Network error');
    }
}

async function adminLogout() {
    await fetch('/api/logout', { method: 'POST' });
    location.reload();
}

// Overview KPI Data
async function loadOverview() {
    try {
        const res = await fetch('/api/admin/overview');
        const data = await res.json();
        if (data.status === 'success') {
            const d = data.data;
            document.getElementById('stat-total-users').textContent = d.total_users;
            document.getElementById('stat-player-balances').textContent = parseFloat(d.total_user_balance).toFixed(2);
            document.getElementById('stat-net-profit').textContent = parseFloat(d.platform_net_profit).toFixed(2);
            document.getElementById('stat-pending-total').textContent = d.pending_deposits + d.pending_withdrawals;

            document.getElementById('badge-pending-dep').textContent = d.pending_deposits;
            document.getElementById('badge-pending-with').textContent = d.pending_withdrawals;

            document.getElementById('ov-period-id').textContent = d.current_period;
            const sec = d.seconds_remaining;
            document.getElementById('ov-countdown').textContent = `00:${sec < 10 ? '0' + sec : sec}`;
            document.getElementById('ov-mode').textContent = d.game_mode === 'house_edge' ? 'Smart House Edge (Max Profit)' : (d.game_mode === 'random' ? 'Fair Random RNG' : 'Manual Override');

            const ovLabel = document.getElementById('active-override-label');
            if (d.next_override !== '') {
                ovLabel.textContent = `FORCED NUMBER: ${d.next_override}`;
                ovLabel.className = 'text-danger font-weight-bold';
            } else {
                ovLabel.textContent = `AUTOMATIC (${d.game_mode.toUpperCase()})`;
                ovLabel.className = 'text-warning font-weight-bold';
            }

            const radios = document.querySelectorAll('input[name="game-mode-rad"]');
            radios.forEach(r => {
                r.checked = (r.value === d.game_mode);
            });

            renderLiveBets(d.current_bets);
        }
    } catch (e) {
        console.error('Overview error:', e);
    }
}

function renderLiveBets(bets) {
    const tbody = document.getElementById('live-bets-table');
    if (!bets || bets.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" class="text-center text-muted">No bets in this round yet.</td></tr>';
        return;
    }
    tbody.innerHTML = bets.map(b => `
        <tr>
            <td><strong>${b.select_type.toUpperCase()}</strong></td>
            <td><span class="text-gold font-weight-bold">${b.select_value.toUpperCase()}</span></td>
            <td><strong>Rs. ${parseFloat(b.total).toFixed(2)}</strong></td>
        </tr>
    `).join('');
}

// Game Control Handlers (Win Go)
async function setNextOverride(num) {
    if (!confirm(`Are you sure you want to FORCE winning number ${num} for the next round?`)) return;

    try {
        const res = await fetch('/api/admin/set-game-control', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ override: String(num) })
        });
        const data = await res.json();
        if (data.status === 'success') {
            alert(`Winning number ${num} locked for the next round!`);
            loadOverview();
        }
    } catch (e) {
        alert('Error setting override');
    }
}

async function clearOverride() {
    try {
        const res = await fetch('/api/admin/set-game-control', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ override: '' })
        });
        const data = await res.json();
        if (data.status === 'success') {
            alert('Override cleared. Returned to automatic mode.');
            loadOverview();
        }
    } catch (e) {
        alert('Error clearing override');
    }
}

async function changeGameMode(mode) {
    try {
        await fetch('/api/admin/set-game-control', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode })
        });
        loadOverview();
    } catch (e) {
        alert('Error updating game mode');
    }
}

// Satta King Admin Management
async function loadAdminSatta() {
    try {
        const res = await fetch('/api/satta/live');
        const data = await res.json();
        if (data.status === 'success') {
            const r = data.results;
            document.getElementById('adm-satta-DISAWAR').textContent = r.DISAWAR || '--';
            document.getElementById('adm-satta-FARIDABAD').textContent = r.FARIDABAD || '--';
            document.getElementById('adm-satta-GHAZIABAD').textContent = r.GHAZIABAD || '--';
            document.getElementById('adm-satta-GALI').textContent = r.GALI || '--';
        }
    } catch (e) {
        console.error('Satta admin error:', e);
    }
}

async function submitAdminSattaResult() {
    const market = document.getElementById('adm-satta-market').value;
    let number = document.getElementById('adm-satta-number').value.trim();

    if (!number || number.length < 1 || number.length > 2) {
        return alert('Please enter 2 digit winning number (00 to 99)');
    }
    number = number.padStart(2, '0');

    if (!confirm(`Are you sure you want to declare ${market} result as ${number}? All player bets will be settled immediately!`)) {
        return;
    }

    try {
        const res = await fetch('/api/admin/satta/set-result', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ market, number })
        });
        const data = await res.json();
        if (data.status === 'success') {
            alert(data.message);
            loadAdminSatta();
            loadOverview();
        } else {
            alert(data.message || 'Failed to set result');
        }
    } catch (e) {
        alert('Network error');
    }
}

// Deposits Management
async function loadDeposits() {
    try {
        const res = await fetch('/api/admin/transactions?type=deposit&status=pending');
        const data = await res.json();
        const tbody = document.getElementById('deposits-table-body');

        if (data.status === 'success' && data.transactions.length > 0) {
            tbody.innerHTML = data.transactions.map(t => `
                <tr>
                    <td>#${t.id}</td>
                    <td><strong>${t.user_phone}</strong></td>
                    <td><span class="badge" style="background:#238636;">${t.method.toUpperCase()}</span></td>
                    <td><strong class="text-success">Rs. ${t.amount}</strong></td>
                    <td><code style="color:#F5A623; font-weight:700;">${t.tx_id || 'N/A'}</code></td>
                    <td>${t.account_info || ''}</td>
                    <td>${new Date(t.created_at).toLocaleTimeString()}</td>
                    <td>
                        <button class="btn-action-approve" onclick="processTx(${t.id}, 'approve')">Approve</button>
                        <button class="btn-action-reject" onclick="processTx(${t.id}, 'reject')">Reject</button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">No pending deposit requests.</td></tr>';
        }
    } catch (e) {
        console.error(e);
    }
}

// Withdrawals Management
async function loadWithdrawals() {
    try {
        const res = await fetch('/api/admin/transactions?type=withdraw&status=pending');
        const data = await res.json();
        const tbody = document.getElementById('withdrawals-table-body');

        if (data.status === 'success' && data.transactions.length > 0) {
            tbody.innerHTML = data.transactions.map(t => `
                <tr>
                    <td>#${t.id}</td>
                    <td><strong>${t.user_phone}</strong></td>
                    <td><span class="badge" style="background:#1F6FEB;">${t.method.toUpperCase()}</span></td>
                    <td><strong class="text-danger">Rs. ${t.amount}</strong></td>
                    <td><code style="color:#FFD25F;">${t.account_info || ''}</code></td>
                    <td>${new Date(t.created_at).toLocaleTimeString()}</td>
                    <td>
                        <button class="btn-action-approve" onclick="processTx(${t.id}, 'approve')">Paid & Approve</button>
                        <button class="btn-action-reject" onclick="processTx(${t.id}, 'reject')">Refund & Reject</button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">No pending withdrawal requests.</td></tr>';
        }
    } catch (e) {
        console.error(e);
    }
}

async function processTx(txId, action) {
    if (!confirm(`Are you sure you want to ${action.toUpperCase()} transaction #${txId}?`)) return;

    try {
        const res = await fetch('/api/admin/approve-transaction', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tx_id: txId, action })
        });
        const data = await res.json();
        if (data.status === 'success') {
            alert(data.message);
            if (currentAdminTab === 'deposits') loadDeposits();
            if (currentAdminTab === 'withdrawals') loadWithdrawals();
            loadOverview();
        } else {
            alert(data.message || 'Action failed');
        }
    } catch (e) {
        alert('Network error');
    }
}

// Users Database & Plain Password Display
async function loadUsers(search = '') {
    try {
        const res = await fetch(`/api/admin/users?search=${encodeURIComponent(search)}`);
        const data = await res.json();
        const tbody = document.getElementById('users-table-body');

        if (data.status === 'success' && data.users.length > 0) {
            tbody.innerHTML = data.users.map(u => `
                <tr>
                    <td>#${u.id}</td>
                    <td><strong>${u.phone}</strong></td>
                    <td><code style="color:#FFD25F; font-size:0.95rem; font-weight:800; background:rgba(245,166,35,0.1); padding:2px 8px; border-radius:4px;">${u.plain_password || 'admin123456'}</code></td>
                    <td><strong class="text-gold">Rs. ${parseFloat(u.balance).toFixed(2)}</strong></td>
                    <td><code>${u.invitation_code}</code></td>
                    <td>${u.referred_by || '-'}</td>
                    <td><span class="badge" style="background: ${u.status === 'active' ? '#238636' : '#DA3633'}">${u.status.toUpperCase()}</span></td>
                    <td>${new Date(u.created_at).toLocaleDateString()}</td>
                    <td>
                        <button class="btn-sm-adj" onclick="adjustBalance(${u.id}, 'add')">+ Add Bal</button>
                        <button class="btn-sm-adj" style="color:#F87171;" onclick="adjustBalance(${u.id}, 'subtract')">- Deduct</button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted">No users found.</td></tr>';
        }
    } catch (e) {
        console.error(e);
    }
}

let searchTimer = null;
function searchUsers() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        const q = document.getElementById('user-search-input').value.trim();
        loadUsers(q);
    }, 300);
}

async function adjustBalance(userId, action) {
    const promptMsg = action === 'add' ? 'Enter amount (Rs.) to ADD to user balance:' : 'Enter amount (Rs.) to DEDUCT from user balance:';
    const amountStr = prompt(promptMsg);
    if (!amountStr) return;
    const amount = parseFloat(amountStr);
    if (isNaN(amount) || amount <= 0) return alert('Invalid amount');

    try {
        const res = await fetch('/api/admin/update-user-balance', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: userId, amount, action })
        });
        const data = await res.json();
        if (data.status === 'success') {
            alert('Balance adjusted successfully!');
            loadUsers(document.getElementById('user-search-input').value.trim());
            loadOverview();
        } else {
            alert(data.message || 'Failed to adjust balance');
        }
    } catch (e) {
        alert('Network error');
    }
}

// Payment Settings (with UPI)
async function loadSettings() {
    try {
        const res = await fetch('/api/settings/public');
        const data = await res.json();
        if (data.status === 'success') {
            const s = data.settings;
            document.getElementById('cfg-upi-id').value = s.upi_id || '';
            document.getElementById('cfg-upi-title').value = s.upi_title || '';
            document.getElementById('cfg-ep-title').value = s.easypaisa_title || '';
            document.getElementById('cfg-ep-num').value = s.easypaisa_number || '';
            document.getElementById('cfg-jc-title').value = s.jazzcash_title || '';
            document.getElementById('cfg-jc-num').value = s.jazzcash_number || '';
            document.getElementById('cfg-usdt').value = s.usdt_address || '';
            document.getElementById('cfg-tg').value = s.telegram_support || '';
        }
    } catch (e) {
        console.error(e);
    }
}

async function saveSettings() {
    const payload = {
        upi_id: document.getElementById('cfg-upi-id').value.trim(),
        upi_title: document.getElementById('cfg-upi-title').value.trim(),
        easypaisa_title: document.getElementById('cfg-ep-title').value.trim(),
        easypaisa_number: document.getElementById('cfg-ep-num').value.trim(),
        jazzcash_title: document.getElementById('cfg-jc-title').value.trim(),
        jazzcash_number: document.getElementById('cfg-jc-num').value.trim(),
        usdt_address: document.getElementById('cfg-usdt').value.trim(),
        telegram_support: document.getElementById('cfg-tg').value.trim()
    };

    try {
        const res = await fetch('/api/admin/update-settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.status === 'success') {
            alert('Settings saved successfully! Updated on live player app.');
        } else {
            alert(data.message || 'Failed to save settings');
        }
    } catch (e) {
        alert('Network error');
    }
}

// Ludo Admin Control Handlers
async function loadAdminLudo() {
    try {
        const res = await fetch('/api/admin/ludo/rooms');
        const data = await res.json();
        const tbody = document.getElementById('adm-ludo-rooms-table');

        if (data.status === 'success' && data.rooms.length > 0) {
            tbody.innerHTML = data.rooms.map(r => `
                <tr>
                    <td><code>${r.room_id}</code></td>
                    <td><strong>${r.mode.toUpperCase()}</strong></td>
                    <td><strong class="text-gold">Rs. ${r.entry_fee}</strong></td>
                    <td>${r.players.map(p => `${p.name} (${p.color.toUpperCase()}${p.is_bot ? ' BOT' : ''})`).join(', ')}</td>
                    <td><span class="badge" style="background:#F5A623; color:#1a1405;">${r.current_turn_color.toUpperCase()}</span></td>
                    <td><span class="badge" style="background: ${r.status === 'playing' ? '#238636' : '#1F6FEB'}">${r.status.toUpperCase()}</span></td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">No active Ludo rooms currently playing.</td></tr>';
        }
    } catch (e) {
        console.error('Ludo admin load error:', e);
    }
}

async function saveAdminLudoSettings() {
    const bot_mode = document.getElementById('adm-ludo-bot-mode').value;
    const commission = document.getElementById('adm-ludo-commission').value;

    try {
        const res = await fetch('/api/admin/ludo/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bot_mode, commission })
        });
        const data = await res.json();
        if (data.status === 'success') {
            alert('Ludo AI Bot and Commission settings updated successfully!');
        } else {
            alert('Failed to update settings');
        }
    } catch (e) {
        alert('Network error');
    }
}
