// ========================================================
// AS GAMES - Win Go 1-Minute Real-Time Game Engine
// Socket.IO Synchronized Countdown, Freezing & Betting Slip
// ========================================================

let socket = null;
let currentBetType = null;   // 'color', 'number', 'size'
let currentBetValue = null;  // 'green', '7', 'big'
let currentBetAmount = 10;
let currentBetMultiplier = 1;
let currentPeriodId = '';
let activeHistoryTab = 'record';

document.addEventListener('DOMContentLoaded', () => {
    initSocket();
    loadGameHistory();
});

// Initialize WebSocket Connection
function initSocket() {
    socket = io();

    socket.on('connect', () => {
        console.log('Connected to AS Games Realtime Engine');
    });

    socket.on('timer_tick', (data) => {
        currentPeriodId = data.period_id;
        document.getElementById('current-period-display').textContent = data.period_id;

        const sec = data.seconds_remaining;
        const formattedSec = sec < 10 ? `0${sec}` : sec;
        const formattedMin = '00';

        document.getElementById('timer-min').textContent = formattedMin;
        document.getElementById('timer-sec').textContent = formattedSec;

        const freezeOverlay = document.getElementById('freeze-overlay');
        const freezeCounter = document.getElementById('freeze-counter');

        if (sec <= 5 && sec > 0) {
            freezeOverlay.style.display = 'flex';
            freezeCounter.textContent = sec;
            // Close betslip if open during freeze
            closeBetSlip();
        } else {
            freezeOverlay.style.display = 'none';
        }
    });

    socket.on('round_finished', (data) => {
        console.log('Round finished:', data);
        handleRoundSettlement(data);
    });

    socket.on('disconnect', () => {
        console.warn('Disconnected from AS Games server');
    });
}

// Handle Result Popup & Auto-refresh
function handleRoundSettlement(result) {
    // Hide freeze overlay
    document.getElementById('freeze-overlay').style.display = 'none';

    // Update Result Modal
    document.getElementById('res-period-id').textContent = result.period_id;
    const winningBall = document.getElementById('res-winning-ball');
    winningBall.textContent = result.result_number;

    // Apply color styling to winning ball
    winningBall.className = 'winning-ball';
    if (result.result_color === 'green') {
        winningBall.style.background = 'linear-gradient(135deg, #34D399 0%, #059669 100%)';
    } else if (result.result_color === 'red') {
        winningBall.style.background = 'linear-gradient(135deg, #F87171 0%, #B91C1C 100%)';
    } else if (result.result_color === 'red_violet') {
        winningBall.style.background = 'linear-gradient(135deg, #EF4444 50%, #8B5CF6 50%)';
    } else if (result.result_color === 'green_violet') {
        winningBall.style.background = 'linear-gradient(135deg, #10B981 50%, #8B5CF6 50%)';
    } else {
        winningBall.style.background = 'linear-gradient(135deg, #A78BFA 0%, #6D28D9 100%)';
    }

    const colorBadge = document.getElementById('res-color-badge');
    colorBadge.textContent = result.result_color.replace('_', ' + ').toUpperCase();
    colorBadge.className = `badge color-dot ${result.result_color}`;

    const sizeBadge = document.getElementById('res-size-badge');
    sizeBadge.textContent = result.result_size.toUpperCase();
    sizeBadge.className = `badge size-pill ${result.result_size}`;

    // Show popup
    document.getElementById('result-modal').classList.add('active');

    // Auto refresh data
    loadGameHistory();
    if (currentUser) {
        fetchUserInfo();
        loadMyBets();
    }
}

function closeResultModal() {
    document.getElementById('result-modal').classList.remove('active');
}

// Betting Slip Drawer
function openBetSlip(type, value, title) {
    if (!currentUser) {
        openAuthModal('login');
        return;
    }

    // If freeze time, block
    const freeze = document.getElementById('freeze-overlay');
    if (freeze && freeze.style.display === 'flex') {
        showToast('Betting is closed for this round! Please wait for next round.', 'error');
        return;
    }

    currentBetType = type;
    currentBetValue = value;
    currentBetAmount = 10;
    currentBetMultiplier = 1;

    document.getElementById('bs-title').textContent = title;
    updateBetSlipTotal();

    // Reset active chips
    document.querySelectorAll('.amount-chips-row .chip-btn').forEach(b => b.classList.toggle('active', b.dataset.amount === '10'));
    document.querySelectorAll('.multiplier-chips-row .mult-btn').forEach(b => b.classList.toggle('active', b.dataset.mult === '1'));

    document.getElementById('betslip-modal').classList.add('active');
}

function closeBetSlip() {
    document.getElementById('betslip-modal').classList.remove('active');
}

function setBetAmount(amt) {
    currentBetAmount = amt;
    document.querySelectorAll('.amount-chips-row .chip-btn').forEach(b => {
        b.classList.toggle('active', parseInt(b.dataset.amount) === amt);
    });
    updateBetSlipTotal();
}

function setBetMultiplier(mult) {
    currentBetMultiplier = mult;
    document.querySelectorAll('.multiplier-chips-row .mult-btn').forEach(b => {
        b.classList.toggle('active', parseInt(b.dataset.mult) === mult);
    });
    updateBetSlipTotal();
}

function updateBetSlipTotal() {
    const total = currentBetAmount * currentBetMultiplier;
    document.getElementById('bs-total-amount').textContent = total;
}

async function confirmBet() {
    if (!currentUser) {
        openAuthModal('login');
        return;
    }

    const total = currentBetAmount * currentBetMultiplier;
    if (total > currentUser.balance) {
        showToast('Insufficient balance! Please recharge.', 'error');
        switchTab('recharge');
        closeBetSlip();
        return;
    }

    try {
        const res = await fetch('/api/game/bet', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                select_type: currentBetType,
                select_value: currentBetValue,
                amount: currentBetAmount,
                multiplier: currentBetMultiplier
            })
        });
        const data = await res.json();

        if (data.status === 'success') {
            showToast(`Bet placed on ${currentBetType} ${currentBetValue} (Rs. ${total})`, 'success');
            currentUser.balance = data.new_balance;
            updateUserUI();
            closeBetSlip();
            loadMyBets();
        } else {
            showToast(data.message || 'Bet placement failed', 'error');
        }
    } catch (e) {
        showToast('Network error while placing bet', 'error');
    }
}

// History & Trend Navigation
function switchHistoryTab(tab) {
    activeHistoryTab = tab;
    document.querySelectorAll('.h-tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.htab-content').forEach(c => c.classList.remove('active'));

    const btn = Array.from(document.querySelectorAll('.h-tab')).find(b => b.textContent.toLowerCase().includes(tab));
    if (btn) btn.classList.add('active');

    const targetContent = document.getElementById(`htab-${tab}`);
    if (targetContent) targetContent.classList.add('active');

    if (tab === 'mybets') {
        loadMyBets();
    } else if (tab === 'chart') {
        loadTrendChart();
    }
}

// Load Past Rounds History Table
async function loadGameHistory() {
    try {
        const res = await fetch('/api/game/history?limit=15');
        const data = await res.json();
        if (data.status === 'success') {
            renderHistoryTable(data.history);
            if (activeHistoryTab === 'chart') renderTrendChart(data.history);
        }
    } catch (e) {
        console.error('Error fetching game history:', e);
    }
}

function renderHistoryTable(history) {
    const tbody = document.getElementById('history-table-body');
    if (!history || history.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">No rounds completed yet.</td></tr>';
        return;
    }

    tbody.innerHTML = history.map(row => {
        let ballStyle = '';
        if (row.result_color === 'green') ballStyle = 'background: #10B981;';
        else if (row.result_color === 'red') ballStyle = 'background: #EF4444;';
        else if (row.result_color === 'red_violet') ballStyle = 'background: linear-gradient(135deg, #EF4444 50%, #8B5CF6 50%);';
        else if (row.result_color === 'green_violet') ballStyle = 'background: linear-gradient(135deg, #10B981 50%, #8B5CF6 50%);';
        else ballStyle = 'background: #8B5CF6;';

        return `
            <tr>
                <td style="font-family: var(--font-number); font-weight: 700;">${row.period_id}</td>
                <td><span class="ball-badge" style="${ballStyle}">${row.result_number}</span></td>
                <td><span class="size-pill ${row.result_size}">${row.result_size.toUpperCase()}</span></td>
                <td><span class="color-dot ${row.result_color}"></span></td>
            </tr>
        `;
    }).join('');
}

// Load & Render Visual Trend Chart
async function loadTrendChart() {
    try {
        const res = await fetch('/api/game/history?limit=12');
        const data = await res.json();
        if (data.status === 'success') {
            renderTrendChart(data.history);
        }
    } catch (e) {
        console.error(e);
    }
}

function renderTrendChart(history) {
    const box = document.getElementById('trend-chart-box');
    if (!history || history.length === 0) {
        box.innerHTML = '<p class="text-center text-muted py-3">No trend data yet.</p>';
        return;
    }

    // Render a grid showing number positions 0 to 9 for each period
    let html = `
        <div style="display: flex; flex-direction: column; gap: 8px; overflow-x: auto; padding: 10px 0;">
            <div style="display: flex; gap: 6px; font-weight: 700; font-size: 0.72rem; color: var(--text-muted); border-bottom: 1px solid var(--border-color); padding-bottom: 6px;">
                <span style="width: 70px;">Period</span>
                ${[0,1,2,3,4,5,6,7,8,9].map(n => `<span style="width: 26px; text-align: center;">${n}</span>`).join('')}
            </div>
    `;

    history.forEach(row => {
        const num = row.result_number;
        html += `
            <div style="display: flex; gap: 6px; align-items: center; font-size: 0.75rem;">
                <span style="width: 70px; font-family: var(--font-number); color: var(--text-secondary);">${row.period_id.slice(-4)}</span>
                ${[0,1,2,3,4,5,6,7,8,9].map(n => {
                    if (n === num) {
                        return `<span style="width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 800; color: white; background: var(--gold-gradient); box-shadow: 0 0 8px rgba(245, 166, 35, 0.7);">${n}</span>`;
                    } else {
                        return `<span style="width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--text-muted); background: rgba(255,255,255,0.03);">${n}</span>`;
                    }
                }).join('')}
            </div>
        `;
    });

    html += '</div>';
    box.innerHTML = html;
}

// Load My Bets List
async function loadMyBets() {
    const list = document.getElementById('my-bets-list');
    if (!currentUser) {
        list.innerHTML = '<p class="text-center text-muted py-3">Please login to view your betting records.</p>';
        return;
    }

    try {
        const res = await fetch('/api/game/my-bets');
        const data = await res.json();

        if (data.status === 'success' && data.bets.length > 0) {
            list.innerHTML = data.bets.map(b => `
                <div class="my-bet-card ${b.status}">
                    <div class="my-bet-info">
                        <span class="period">${b.period_id} • ${new Date(b.created_at).toLocaleTimeString()}</span>
                        <div class="choice">Bet: ${b.select_type.toUpperCase()} <span class="text-gold">${b.select_value.toUpperCase()}</span> (x${b.multiplier})</div>
                        <small class="text-muted">Total: Rs. ${b.total_amount}</small>
                    </div>
                    <div class="my-bet-res">
                        <strong class="${b.status === 'won' ? 'text-success' : (b.status === 'lost' ? 'text-danger' : 'text-gold')}">
                            ${b.status === 'won' ? `+ Rs. ${b.payout.toFixed(2)}` : (b.status === 'lost' ? `- Rs. ${b.total_amount}` : 'Pending')}
                        </strong>
                        <div><span class="status-badge ${b.status}">${b.status.toUpperCase()}</span></div>
                    </div>
                </div>
            `).join('');
        } else {
            list.innerHTML = '<p class="text-center text-muted py-3">No bets placed yet. Try your luck now!</p>';
        }
    } catch (e) {
        list.innerHTML = '<p class="text-center text-danger py-3">Failed to load bets.</p>';
    }
}
