// ========================================================
// AS GAMES - Main Application Logic, Satta, Ludo, UPI & Saved Cards
// ========================================================

let currentUser = null;
let currentAuthTab = 'login';
let selectedPaymentMethod = 'upi';
let currentDepositAmount = 500;
let systemSettings = {};

// Satta State
let currentSattaBetType = 'jodi';
let currentSattaAmount = 100;

// Ludo State
let currentLudoBetType = 'exact_number';
let currentLudoBetValue = '6';
let currentLudoAmount = 50;
let isLudoRolling = false;

// Saved Withdrawal Accounts State
let savedAccounts = [];
let selectedSavedCardId = null;
let currentCardModalType = 'bank';

document.addEventListener('DOMContentLoaded', () => {
    fetchPublicSettings();
    fetchUserInfo();
    checkUrlParams();
});

// Switch Bottom & Main Tabs
function switchTab(tabName) {
    document.querySelectorAll('.app-view').forEach(view => view.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));

    const targetView = document.getElementById(`view-${tabName}`);
    const targetNav = document.querySelector(`.nav-btn[data-tab="${tabName}"]`);

    if (targetView) targetView.classList.add('active');
    if (targetNav) targetNav.classList.add('active');

    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (tabName === 'wingo') {
        if (typeof loadGameHistory === 'function') loadGameHistory();
        if (currentUser && typeof loadMyBets === 'function') loadMyBets();
    } else if (tabName === 'satta') {
        loadSattaData();
    } else if (tabName === 'promotion') {
        loadReferralStats();
    } else if (tabName === 'withdraw') {
        updateWithdrawBalance();
        loadSavedAccounts();
    } else if (tabName === 'recharge') {
        updatePaymentDisplay();
    } else if (tabName === 'ludo') {
        if (typeof initLudoView === 'function') initLudoView();
    }
}

function checkUrlParams() {
    const urlParams = new URLSearchParams(window.location.search);
    const invite = urlParams.get('invitationCode');
    if (invite) {
        openAuthModal('register');
        const inviteInput = document.getElementById('auth-invitation');
        if (inviteInput) inviteInput.value = invite;
    }
}

// Fetch Public System Settings
async function fetchPublicSettings() {
    try {
        const res = await fetch('/api/settings/public');
        const data = await res.json();
        if (data.status === 'success') {
            systemSettings = data.settings;
            updatePaymentDisplay();
        }
    } catch (e) {
        console.error('Error fetching settings:', e);
    }
}

// Fetch Logged-In User Info
async function fetchUserInfo() {
    try {
        const res = await fetch('/api/user/info');
        const data = await res.json();
        if (data.status === 'success') {
            currentUser = data.user;
            updateUserUI();
        } else {
            currentUser = null;
            updateGuestUI();
        }
    } catch (e) {
        currentUser = null;
        updateGuestUI();
    }
}

function updateUserUI() {
    if (!currentUser) return;
    document.getElementById('header-login-btn').style.display = 'none';
    document.getElementById('header-balance-wrap').style.display = 'flex';
    document.getElementById('header-balance').textContent = parseFloat(currentUser.balance).toFixed(2);
    document.getElementById('home-balance').textContent = parseFloat(currentUser.balance).toFixed(2);
    document.getElementById('withdraw-available-balance').textContent = parseFloat(currentUser.balance).toFixed(2);
    document.getElementById('profile-phone').textContent = currentUser.phone;
    document.getElementById('profile-uid').textContent = `UID: ${currentUser.id} | Code: ${currentUser.invitation_code}`;
    document.getElementById('profile-balance').textContent = parseFloat(currentUser.balance).toFixed(2);
    document.getElementById('profile-vip-tag').textContent = `VIP ${currentUser.vip_level || 1}`;
    document.getElementById('logout-menu-item').style.display = 'flex';
    document.getElementById('my-invitation-code').textContent = currentUser.invitation_code;
    const origin = window.location.origin;
    document.getElementById('my-invitation-link').textContent = `${origin}/?invitationCode=${currentUser.invitation_code}`;
}

function updateGuestUI() {
    document.getElementById('header-login-btn').style.display = 'block';
    document.getElementById('header-balance-wrap').style.display = 'none';
    document.getElementById('home-balance').textContent = '0.00';
    document.getElementById('withdraw-available-balance').textContent = '0.00';
    document.getElementById('profile-phone').textContent = 'Please Login';
    document.getElementById('profile-uid').textContent = 'UID: ------';
    document.getElementById('profile-balance').textContent = '0.00';
    document.getElementById('logout-menu-item').style.display = 'none';
    document.getElementById('my-invitation-code').textContent = 'AS------';
    document.getElementById('my-invitation-link').textContent = 'Login to get referral link';
}

function updateWithdrawBalance() {
    if (currentUser) {
        document.getElementById('withdraw-available-balance').textContent = parseFloat(currentUser.balance).toFixed(2);
    }
}

// Auth Modal
function openAuthModal(mode = 'login') {
    currentAuthTab = mode;
    toggleAuthTab(mode);
    document.getElementById('auth-modal').classList.add('active');
}

function closeAuthModal() {
    document.getElementById('auth-modal').classList.remove('active');
}

function toggleAuthTab(tab) {
    currentAuthTab = tab;
    const loginBtn = document.getElementById('tab-login-btn');
    const registerBtn = document.getElementById('tab-register-btn');
    const inviteGroup = document.getElementById('auth-invite-group');
    const submitBtn = document.getElementById('auth-submit-btn');

    if (tab === 'login') {
        loginBtn.classList.add('active');
        registerBtn.classList.remove('active');
        inviteGroup.style.display = 'none';
        submitBtn.textContent = 'LOGIN';
    } else {
        registerBtn.classList.add('active');
        loginBtn.classList.remove('active');
        inviteGroup.style.display = 'block';
        submitBtn.textContent = 'REGISTER & CLAIM RS.100';
    }
}

async function submitAuth() {
    const phone = document.getElementById('auth-phone').value.trim();
    const password = document.getElementById('auth-password').value.trim();
    const invitationCode = document.getElementById('auth-invitation').value.trim();

    if (!phone) return showToast('Please enter mobile phone number', 'error');
    if (!password) return showToast('Please enter password', 'error');

    const endpoint = currentAuthTab === 'login' ? '/api/login' : '/api/register';
    const payload = { phone, password };
    if (currentAuthTab === 'register') payload.invitationCode = invitationCode;

    try {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (data.status === 'success') {
            showToast(data.message, 'success');
            currentUser = data.user;
            closeAuthModal();
            updateUserUI();
            if (currentAuthTab === 'register' && typeof confetti === 'function') {
                confetti({ particleCount: 80, spread: 60, origin: { y: 0.6 } });
            }
        } else {
            showToast(data.message || 'Operation failed', 'error');
        }
    } catch (e) {
        showToast('Network error, please try again', 'error');
    }
}

async function handleLogout() {
    await fetch('/api/logout', { method: 'POST' });
    currentUser = null;
    updateGuestUI();
    showToast('Logged out successfully', 'info');
    switchTab('home');
}

// Payment Selection (Recharge with QR & UPI)
function selectPaymentMethod(method) {
    selectedPaymentMethod = method;
    document.querySelectorAll('.pm-option').forEach(el => el.classList.remove('active'));
    const target = document.querySelector(`.pm-option[data-method="${method}"]`);
    if (target) target.classList.add('active');
    updatePaymentDisplay();
}

function updatePaymentDisplay() {
    const titleEl = document.getElementById('pm-account-title');
    const numEl = document.getElementById('pm-account-number');
    const qrBox = document.getElementById('qr-code-box');
    const qrImg = document.getElementById('pm-qr-image');
    const titleLbl = document.getElementById('pm-title-lbl');
    const accLbl = document.getElementById('pm-acc-lbl');

    if (selectedPaymentMethod === 'upi') {
        qrBox.style.display = 'flex';
        const upiId = systemSettings.upi_id || 'asgames@okaxis';
        const upiTitle = systemSettings.upi_title || 'AS Games Official';
        titleLbl.textContent = 'UPI Name:';
        accLbl.textContent = 'UPI ID:';
        titleEl.textContent = upiTitle;
        numEl.textContent = upiId;
        qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=upi://pay?pa=${upiId}%26pn=${encodeURIComponent(upiTitle)}%26cu=INR`;
    } else if (selectedPaymentMethod === 'easypaisa') {
        qrBox.style.display = 'flex';
        titleLbl.textContent = 'Account Title:';
        accLbl.textContent = 'Easypaisa Number:';
        const epNum = systemSettings.easypaisa_number || '03001234567';
        titleEl.textContent = systemSettings.easypaisa_title || 'AS Games Official';
        numEl.textContent = epNum;
        qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent('Easypaisa:' + epNum)}`;
    } else if (selectedPaymentMethod === 'jazzcash') {
        qrBox.style.display = 'flex';
        titleLbl.textContent = 'Account Title:';
        accLbl.textContent = 'JazzCash Number:';
        const jcNum = systemSettings.jazzcash_number || '03121234567';
        titleEl.textContent = systemSettings.jazzcash_title || 'AS Games Finance';
        numEl.textContent = jcNum;
        qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent('JazzCash:' + jcNum)}`;
    } else if (selectedPaymentMethod === 'usdt') {
        qrBox.style.display = 'flex';
        titleLbl.textContent = 'Crypto Network:';
        accLbl.textContent = 'TRC20 Address:';
        const usdt = systemSettings.usdt_address || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
        titleEl.textContent = 'USDT (TRON TRC20)';
        numEl.textContent = usdt;
        qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(usdt)}`;
    }
}

function setDepositAmount(amt) {
    currentDepositAmount = amt;
    document.getElementById('deposit-amount-input').value = amt;
    document.querySelectorAll('.preset-chips .chip').forEach(c => {
        c.classList.toggle('active', parseInt(c.textContent.replace(',', '')) === amt);
    });
}

async function submitDeposit() {
    if (!currentUser) return openAuthModal('login');

    const amount = parseFloat(document.getElementById('deposit-amount-input').value);
    const txId = document.getElementById('deposit-txid-input').value.trim();
    const sender = document.getElementById('deposit-sender-input').value.trim();

    if (!amount || amount < 200) return showToast('Minimum deposit is Rs.200', 'error');
    if (!txId) return showToast('Please enter Transaction ID (TID / UTR)', 'error');

    try {
        const res = await fetch('/api/wallet/deposit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                amount,
                method: selectedPaymentMethod,
                tx_id: txId,
                sender_account: sender
            })
        });
        const data = await res.json();
        if (data.status === 'success') {
            showToast(data.message, 'success');
            document.getElementById('deposit-txid-input').value = '';
            document.getElementById('deposit-sender-input').value = '';
            switchTab('profile');
        } else {
            showToast(data.message || 'Deposit submission failed', 'error');
        }
    } catch (e) {
        showToast('Network error, please retry', 'error');
    }
}

// Saved Withdrawal Accounts
async function loadSavedAccounts() {
    if (!currentUser) return;
    const list = document.getElementById('saved-cards-list');
    try {
        const res = await fetch('/api/wallet/saved-accounts');
        const data = await res.json();
        if (data.status === 'success') {
            savedAccounts = data.accounts;
            renderSavedCards();
        }
    } catch (e) {
        list.innerHTML = '<p class="text-center text-muted">Error loading accounts</p>';
    }
}

function renderSavedCards() {
    const list = document.getElementById('saved-cards-list');
    if (!savedAccounts || savedAccounts.length === 0) {
        list.innerHTML = `
            <div class="text-center py-2 text-muted">
                <p>No saved bank or UPI account yet.</p>
                <small>Click "+ Add Bank" or "+ Add UPI" above to save your account once!</small>
            </div>
        `;
        selectedSavedCardId = null;
        return;
    }

    if (!selectedSavedCardId && savedAccounts.length > 0) {
        selectedSavedCardId = savedAccounts[0].id;
    }

    list.innerHTML = savedAccounts.map(acc => `
        <div class="saved-card-item ${acc.id === selectedSavedCardId ? 'selected' : ''}" onclick="selectSavedCard(${acc.id})">
            <input type="radio" name="saved-acc-radio" class="card-radio" ${acc.id === selectedSavedCardId ? 'checked' : ''}>
            <div class="card-info">
                <div class="card-title">
                    <i class="${acc.type === 'upi' ? 'fa-solid fa-qrcode text-gold' : 'fa-solid fa-building-columns text-info'}"></i>
                    ${acc.type === 'upi' ? 'UPI Account: ' + acc.upi_id : acc.bank_name + ' - ' + acc.account_number}
                </div>
                <div class="card-detail">Holder: ${acc.holder_name} ${acc.ifsc_code ? ' | IFSC: ' + acc.ifsc_code : ''}</div>
            </div>
            <button class="btn-del-card" onclick="event.stopPropagation(); deleteSavedAccount(${acc.id})" title="Delete"><i class="fa-solid fa-trash"></i></button>
        </div>
    `).join('');
}

function selectSavedCard(cardId) {
    selectedSavedCardId = cardId;
    renderSavedCards();
}

function openAddCardModal(type) {
    if (!currentUser) return openAuthModal('login');
    currentCardModalType = type;
    document.getElementById('add-card-title').innerHTML = type === 'upi' ? 
        '<i class="fa-solid fa-qrcode text-gold"></i> Save UPI ID' : 
        '<i class="fa-solid fa-building-columns text-gold"></i> Save Bank Account';
    
    document.getElementById('new-bank-fields').style.display = type === 'bank' ? 'block' : 'none';
    document.getElementById('new-upi-fields').style.display = type === 'upi' ? 'block' : 'none';
    document.getElementById('add-card-modal').classList.add('active');
}

function closeAddCardModal() {
    document.getElementById('add-card-modal').classList.remove('active');
}

async function submitSaveAccount() {
    const holder = document.getElementById('new-card-holder').value.trim();
    if (!holder) return showToast('Please enter account holder name', 'error');

    let payload = { type: currentCardModalType, holder_name: holder };
    if (currentCardModalType === 'upi') {
        const upi = document.getElementById('new-upi-id').value.trim();
        if (!upi || !upi.includes('@')) return showToast('Please enter valid UPI ID (e.g. name@upi)', 'error');
        payload.upi_id = upi;
    } else {
        const bName = document.getElementById('new-bank-name').value.trim();
        const bNum = document.getElementById('new-bank-number').value.trim();
        const ifsc = document.getElementById('new-bank-ifsc').value.trim();
        if (!bName || !bNum) return showToast('Bank name and account number required', 'error');
        payload.bank_name = bName;
        payload.account_number = bNum;
        payload.ifsc_code = ifsc;
    }

    try {
        const res = await fetch('/api/wallet/save-account', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.status === 'success') {
            showToast(data.message, 'success');
            closeAddCardModal();
            loadSavedAccounts();
        } else {
            showToast(data.message || 'Failed to save account', 'error');
        }
    } catch (e) {
        showToast('Network error', 'error');
    }
}

async function deleteSavedAccount(cardId) {
    if (!confirm('Remove this saved withdrawal account?')) return;
    try {
        await fetch('/api/wallet/delete-account', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ card_id: cardId })
        });
        loadSavedAccounts();
    } catch (e) {
        console.error(e);
    }
}

// Withdrawal Submission
async function submitWithdrawal() {
    if (!currentUser) return openAuthModal('login');

    if (!savedAccounts || savedAccounts.length === 0 || !selectedSavedCardId) {
        return showToast('Please add & select a withdrawal bank card or UPI first!', 'error');
    }

    const card = savedAccounts.find(c => c.id === selectedSavedCardId);
    if (!card) return showToast('Please select a saved withdrawal card', 'error');

    const amount = parseFloat(document.getElementById('withdraw-amount').value);
    if (!amount || amount < 500) return showToast('Minimum withdrawal is Rs.500', 'error');
    if (amount > currentUser.balance) return showToast('Insufficient balance', 'error');

    const accountInfo = card.type === 'upi' ? 
        `UPI: ${card.upi_id} | Title: ${card.holder_name}` : 
        `Bank: ${card.bank_name} | Acc: ${card.account_number} | IFSC: ${card.ifsc_code} | Title: ${card.holder_name}`;

    try {
        const res = await fetch('/api/wallet/withdraw', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                method: card.type,
                account_info: accountInfo,
                amount
            })
        });
        const data = await res.json();
        if (data.status === 'success') {
            showToast(data.message, 'success');
            document.getElementById('withdraw-amount').value = '';
            fetchUserInfo();
            switchTab('profile');
        } else {
            showToast(data.message || 'Withdrawal failed', 'error');
        }
    } catch (e) {
        showToast('Network error', 'error');
    }
}

// ========================================================
// SATTA KING (GALI, DISAWAR, FARIDABAD, GHAZIABAD)
// ========================================================

async function loadSattaData() {
    try {
        const res = await fetch('/api/satta/live');
        const data = await res.json();
        if (data.status === 'success') {
            const r = data.results;
            document.getElementById('satta-res-DISAWAR').textContent = r.DISAWAR || '--';
            document.getElementById('satta-res-FARIDABAD').textContent = r.FARIDABAD || '--';
            document.getElementById('satta-res-GHAZIABAD').textContent = r.GHAZIABAD || '--';
            document.getElementById('satta-res-GALI').textContent = r.GALI || '--';

            renderSattaChart(data.history);
        }
    } catch (e) {
        console.error('Satta data load error:', e);
    }
    if (currentUser) loadMySattaBets();
}

function renderSattaChart(history) {
    const tbody = document.getElementById('satta-chart-body');
    if (!history || history.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">No records yet.</td></tr>';
        return;
    }
    tbody.innerHTML = history.map(h => `
        <tr>
            <td style="font-family:var(--font-number);">${h.result_date}</td>
            <td><strong>${h.market}</strong></td>
            <td><span class="ball-badge" style="background:#F5A623; color:#1a1405; font-size:1.05rem;">${h.result_number}</span></td>
            <td><small class="badge" style="background:rgba(16,185,129,0.2); color:#10B981;">${h.source.toUpperCase()}</small></td>
        </tr>
    `).join('');
}

function setSattaBetType(type) {
    currentSattaBetType = type;
    document.querySelectorAll('.satta-type-chips .chip-type').forEach(b => {
        b.classList.toggle('active', b.dataset.type === type);
    });

    const lbl = document.getElementById('satta-number-label');
    const input = document.getElementById('satta-number-input');

    if (type === 'jodi') {
        lbl.textContent = 'Enter Single Jodi (00 to 99):';
        input.placeholder = 'e.g. 47';
        input.maxLength = 2;
    } else if (type === 'haruf_andar') {
        lbl.textContent = 'Enter Haruf Andar (0 to 9):';
        input.placeholder = 'e.g. 4';
        input.maxLength = 1;
    } else {
        lbl.textContent = 'Enter Haruf Bahar (0 to 9):';
        input.placeholder = 'e.g. 7';
        input.maxLength = 1;
    }
    updateSattaPayoutCalc();
}

function setSattaAmount(amt) {
    currentSattaAmount = amt;
    document.getElementById('satta-amount-input').value = amt;
    updateSattaPayoutCalc();
}

function updateSattaPayoutCalc() {
    const amt = parseFloat(document.getElementById('satta-amount-input').value) || 0;
    const mult = currentSattaBetType === 'jodi' ? 90 : 9;
    const total = amt * mult;
    document.getElementById('satta-payout-calc').textContent = `Rs. ${total.toLocaleString()}`;
}

document.addEventListener('input', (e) => {
    if (e.target.id === 'satta-amount-input') updateSattaPayoutCalc();
});

async function submitSattaBet() {
    if (!currentUser) return openAuthModal('login');

    const market = document.getElementById('satta-market-select').value;
    let number = document.getElementById('satta-number-input').value.trim();
    const amount = parseFloat(document.getElementById('satta-amount-input').value);

    if (currentSattaBetType === 'jodi') {
        if (!number || number.length < 1 || number.length > 2) return showToast('Please enter a 2-digit Jodi (00-99)', 'error');
        number = number.padStart(2, '0');
    } else {
        if (!number || number.length !== 1) return showToast('Please enter a 1-digit Haruf (0-9)', 'error');
    }

    if (!amount || amount < 10) return showToast('Minimum bet is Rs.10', 'error');
    if (amount > currentUser.balance) return showToast('Insufficient balance', 'error');

    try {
        const res = await fetch('/api/satta/bet', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                market,
                bet_type: currentSattaBetType,
                number,
                amount
            })
        });
        const data = await res.json();
        if (data.status === 'success') {
            showToast(data.message, 'success');
            currentUser.balance = data.new_balance;
            updateUserUI();
            document.getElementById('satta-number-input').value = '';
            loadMySattaBets();
        } else {
            showToast(data.message || 'Satta bet failed', 'error');
        }
    } catch (e) {
        showToast('Network error', 'error');
    }
}

async function loadMySattaBets() {
    const list = document.getElementById('my-satta-bets-list');
    try {
        const res = await fetch('/api/satta/my-bets');
        const data = await res.json();
        if (data.status === 'success' && data.bets.length > 0) {
            list.innerHTML = data.bets.map(b => `
                <div class="my-bet-card ${b.status}">
                    <div class="my-bet-info">
                        <span class="period">${b.bet_date} • ${b.market}</span>
                        <div class="choice">${b.bet_type.toUpperCase()}: <span class="text-gold font-weight-bold">${b.number}</span></div>
                        <small class="text-muted">Wager: Rs. ${b.amount}</small>
                    </div>
                    <div class="my-bet-res">
                        <strong class="${b.status === 'won' ? 'text-success' : (b.status === 'lost' ? 'text-danger' : 'text-gold')}">
                            ${b.status === 'won' ? `+ Rs. ${b.payout}` : (b.status === 'lost' ? `- Rs. ${b.amount}` : 'Pending')}
                        </strong>
                        <div><span class="status-badge ${b.status}">${b.status.toUpperCase()}</span></div>
                    </div>
                </div>
            `).join('');
        } else {
            list.innerHTML = '<p class="text-center text-muted py-2">No Satta bets placed yet.</p>';
        }
    } catch (e) {
        console.error(e);
    }
}

// ========================================================
// LUDO DICE GAME
// ========================================================

function selectLudoBet(type, value) {
    currentLudoBetType = type;
    currentLudoBetValue = value;

    // Reset styles
    document.querySelectorAll('.ludo-num-row .ludo-btn').forEach(b => b.classList.toggle('active', type === 'exact_number' && b.dataset.val === value));
    document.querySelectorAll('.ludo-hl-btn').forEach(b => b.classList.toggle('active', type === 'high_low' && b.dataset.val === value));
    document.querySelectorAll('.ludo-oe-btn').forEach(b => b.classList.toggle('active', type === 'odd_even' && b.dataset.val === value));

    const msg = document.getElementById('dice-roll-msg');
    msg.textContent = `Selected: ${type.toUpperCase()} -> ${value.toUpperCase()}`;
}

function setLudoAmount(amt) {
    currentLudoAmount = amt;
    document.getElementById('ludo-amount-input').value = amt;
    document.querySelectorAll('.amount-chips-row .chip-btn').forEach(b => {
        b.classList.toggle('active', parseInt(b.textContent) === amt);
    });
}

async function playLudoRoll() {
    if (!currentUser) return openAuthModal('login');
    if (isLudoRolling) return;

    const amt = parseFloat(document.getElementById('ludo-amount-input').value);
    if (!amt || amt < 10) return showToast('Minimum bet is Rs.10', 'error');
    if (amt > currentUser.balance) return showToast('Insufficient balance! Please recharge.', 'error');

    isLudoRolling = true;
    const diceEl = document.getElementById('ludo-dice');
    const msgEl = document.getElementById('dice-roll-msg');
    const btn = document.getElementById('ludo-roll-btn');

    diceEl.classList.add('rolling');
    msgEl.textContent = 'Rolling the dice... 🎲';
    btn.disabled = true;

    try {
        const res = await fetch('/api/ludo/roll', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                bet_type: currentLudoBetType,
                bet_value: currentLudoBetValue,
                amount: amt
            })
        });
        const data = await res.json();

        setTimeout(() => {
            diceEl.classList.remove('rolling');
            btn.disabled = false;
            isLudoRolling = false;

            if (data.status === 'success') {
                const dicePips = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
                document.getElementById('dice-display-num').textContent = dicePips[data.dice_rolled - 1];
                msgEl.textContent = data.message;

                currentUser.balance = data.new_balance;
                updateUserUI();

                if (data.won && typeof confetti === 'function') {
                    confetti({ particleCount: 70, spread: 60, origin: { y: 0.5 } });
                }
            } else {
                showToast(data.message || 'Roll failed', 'error');
            }
        }, 900);

    } catch (e) {
        diceEl.classList.remove('rolling');
        btn.disabled = false;
        isLudoRolling = false;
        showToast('Network error while rolling', 'error');
    }
}

// Copy Text Helper
function copyText(elementId) {
    const el = document.getElementById(elementId);
    if (!el) return;
    const text = el.textContent.trim();
    navigator.clipboard.writeText(text).then(() => {
        showToast('Copied to clipboard!', 'success');
    }).catch(() => {
        showToast('Copied: ' + text, 'info');
    });
}

function copyReferralLink() {
    const link = document.getElementById('my-invitation-link').textContent.trim();
    if (!currentUser) return openAuthModal('login');
    navigator.clipboard.writeText(link).then(() => {
        showToast('Referral link copied! Share with friends.', 'success');
    });
}

function openCustomerService() {
    const link = systemSettings.telegram_support || 'https://t.me/asgames_support';
    window.open(link, '_blank');
}

// Transactions Modal
async function openTransactionModal() {
    if (!currentUser) return openAuthModal('login');
    document.getElementById('tx-modal').classList.add('active');
    const wrap = document.getElementById('tx-list-wrap');
    wrap.innerHTML = '<p class="text-center text-muted py-3">Loading transactions...</p>';

    try {
        const res = await fetch('/api/wallet/transactions');
        const data = await res.json();
        if (data.status === 'success' && data.transactions.length > 0) {
            wrap.innerHTML = data.transactions.map(tx => `
                <div class="my-bet-card ${tx.status}">
                    <div class="my-bet-info">
                        <span class="period">${new Date(tx.created_at).toLocaleString()}</span>
                        <div class="choice">${tx.type.toUpperCase()} - ${tx.method || ''}</div>
                        <small class="text-muted">${tx.account_info || ''}</small>
                    </div>
                    <div class="my-bet-res">
                        <strong class="${tx.type === 'deposit' || tx.type === 'win_credit' || tx.type === 'commission' ? 'text-success' : 'text-danger'}">
                            ${tx.type === 'withdraw' || tx.type === 'bet_debit' ? '-' : '+'} Rs. ${tx.amount}
                        </strong>
                        <div><span class="status-badge ${tx.status}">${tx.status.toUpperCase()}</span></div>
                    </div>
                </div>
            `).join('');
        } else {
            wrap.innerHTML = '<p class="text-center text-muted py-3">No transactions found.</p>';
        }
    } catch (e) {
        wrap.innerHTML = '<p class="text-center text-danger py-3">Error loading transactions.</p>';
    }
}

function closeTransactionModal() {
    document.getElementById('tx-modal').classList.remove('active');
}

// Toast Alert
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(-10px)';
        toast.style.transition = 'all 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 2800);
}
