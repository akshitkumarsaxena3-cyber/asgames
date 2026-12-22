// ========================================================
// AS GAMES - Authentic 15x15 Classic Ludo Board & Token Engine
// Real 3D Tokens (Goti), Real-Time Multiplayer & Smart AI Bots
// ========================================================

let activeLudoRoom = null;
let currentLudoMode = '2p';
let currentLudoFee = 20;
let humanLegalTokens = [];
let isLudoPracticeMode = false;
let practiceDiceVal = null;
let practiceCanRoll = true;

const START_OFFSETS = {
    'red': 0,
    'green': 13,
    'yellow': 26,
    'blue': 39
};

// Track Coordinates: Mapping of 52 Outer Track squares to 15x15 Grid (Row, Col)
const TRACK_COORDINATES = [
    // Red Start side (Col 0-5, Row 6)
    [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
    // Up into Green corridor (Cols 6, 7, 8)
    [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
    [0, 7], // Top junction
    [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
    // Right into Green / Yellow (Rows 6, 7, 8)
    [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
    [7, 14], // Right junction
    [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
    // Down into Blue corridor (Cols 8, 7, 6)
    [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
    [14, 7], // Bottom junction
    [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
    // Left into Blue / Red
    [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
    [7, 0], // Left junction
    [6, 0]  // Back to start loop
];

// Colored Home Straight Paths (Steps 52 to 56)
const HOME_PATHS = {
    'red':    [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
    'green':  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
    'yellow': [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
    'blue':   [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]]
};

const SAFE_INDICES = [0, 8, 13, 21, 26, 34, 39, 47];

document.addEventListener('DOMContentLoaded', () => {
    initLudoSocketListeners();
    initLudoView();
});

function initLudoSocketListeners() {
    if (typeof socket !== 'undefined' && socket) {
        socket.on('ludo_state_update', (room) => {
            if (activeLudoRoom && !isLudoPracticeMode && activeLudoRoom.room_id === room.room_id) {
                activeLudoRoom = room;
                renderLudoRoomState();
            }
        });

        socket.on('ludo_dice_rolled', (data) => {
            if (activeLudoRoom && !isLudoPracticeMode && activeLudoRoom.room_id === data.room_id) {
                animateLudoDice(data.dice);
            }
        });
    }
}

// Ludo Lobby Mode & Stake Handlers
function setLudoGameMode(mode) {
    currentLudoMode = mode;
    const b2p = document.getElementById('ludo-mode-2p');
    const b4p = document.getElementById('ludo-mode-4p');
    if (b2p) b2p.classList.toggle('active', mode === '2p');
    if (b4p) b4p.classList.toggle('active', mode === '4p');

    const greenCard = document.getElementById('pcard-green');
    const blueCard = document.getElementById('pcard-blue');
    if (greenCard) greenCard.style.display = (mode === '4p') ? 'flex' : 'none';
    if (blueCard) blueCard.style.display = (mode === '4p') ? 'flex' : 'none';

    updateLudoPrizePreview();
}

function setLudoLobbyFee(fee) {
    currentLudoFee = fee;
    document.querySelectorAll('#ludo-fee-selector .chip, .preset-chips .chip').forEach(c => {
        const val = parseInt(c.textContent.replace('Rs. ', '').replace(',', ''));
        if (!isNaN(val)) {
            c.classList.toggle('active', val === fee);
        }
    });
    updateLudoPrizePreview();
}

function updateLudoPrizePreview() {
    const playersCount = currentLudoMode === '2p' ? 2 : 4;
    const totalPot = currentLudoFee * playersCount;
    const netWin = totalPot * 0.90; // 10% platform commission
    const txt = `Win Rs. ${netWin.toFixed(2)}`;

    const prevEl = document.getElementById('ludo-prize-preview');
    if (prevEl) prevEl.textContent = `${txt} (${playersCount}X!)`;

    const btnLbl = document.getElementById('ludo-btn-prize-lbl');
    if (btnLbl) btnLbl.textContent = txt;

    const potEl = document.getElementById('ludo-active-pot');
    if (potEl && (!activeLudoRoom || activeLudoRoom.status !== 'playing')) {
        potEl.textContent = netWin.toFixed(2);
    }
}

// Build 15x15 Ludo Board Grid
function buildLudoBoardDOM() {
    const board = document.getElementById('ludo-board-grid');
    if (!board) return;
    board.innerHTML = '';

    // 1. Red Base (Top-Left: 6x6)
    const redBase = document.createElement('div');
    redBase.className = 'l-base red';
    redBase.innerHTML = `
        <div class="base-inner-box">
            <div class="base-pocket" id="pocket-red-0"></div>
            <div class="base-pocket" id="pocket-red-1"></div>
            <div class="base-pocket" id="pocket-red-2"></div>
            <div class="base-pocket" id="pocket-red-3"></div>
        </div>
    `;
    board.appendChild(redBase);

    // 2. Green Base (Top-Right: 6x6)
    const greenBase = document.createElement('div');
    greenBase.className = 'l-base green';
    greenBase.innerHTML = `
        <div class="base-inner-box">
            <div class="base-pocket" id="pocket-green-0"></div>
            <div class="base-pocket" id="pocket-green-1"></div>
            <div class="base-pocket" id="pocket-green-2"></div>
            <div class="base-pocket" id="pocket-green-3"></div>
        </div>
    `;
    board.appendChild(greenBase);

    // 3. Blue Base (Bottom-Left: 6x6)
    const blueBase = document.createElement('div');
    blueBase.className = 'l-base blue';
    blueBase.innerHTML = `
        <div class="base-inner-box">
            <div class="base-pocket" id="pocket-blue-0"></div>
            <div class="base-pocket" id="pocket-blue-1"></div>
            <div class="base-pocket" id="pocket-blue-2"></div>
            <div class="base-pocket" id="pocket-blue-3"></div>
        </div>
    `;
    board.appendChild(blueBase);

    // 4. Yellow Base (Bottom-Right: 6x6)
    const yellowBase = document.createElement('div');
    yellowBase.className = 'l-base yellow';
    yellowBase.innerHTML = `
        <div class="base-inner-box">
            <div class="base-pocket" id="pocket-yellow-0"></div>
            <div class="base-pocket" id="pocket-yellow-1"></div>
            <div class="base-pocket" id="pocket-yellow-2"></div>
            <div class="base-pocket" id="pocket-yellow-3"></div>
        </div>
    `;
    board.appendChild(yellowBase);

    // 5. Center Home Finish (Rows 7-9, Cols 7-9)
    const centerHome = document.createElement('div');
    centerHome.className = 'l-center-home';
    centerHome.id = 'cell-center-home';
    centerHome.innerHTML = '<i class="fa-solid fa-crown text-gold"></i>';
    board.appendChild(centerHome);

    // 6. Build the track cells for rows 0 to 14, cols 0 to 14
    for (let r = 0; r < 15; r++) {
        for (let c = 0; c < 15; c++) {
            // Skip 4 corner bases (6x6) and center (3x3)
            const inRedBase = (r < 6 && c < 6);
            const inGreenBase = (r < 6 && c >= 9);
            const inBlueBase = (r >= 9 && c < 6);
            const inYellowBase = (r >= 9 && c >= 9);
            const inCenter = (r >= 6 && r <= 8 && c >= 6 && c <= 8);

            if (inRedBase || inGreenBase || inBlueBase || inYellowBase || inCenter) continue;

            const cell = document.createElement('div');
            cell.className = 'l-cell';
            cell.id = `grid-cell-${r}-${c}`;
            cell.style.gridRow = `${r + 1}`;
            cell.style.gridColumn = `${c + 1}`;

            // Check if start or safe spot
            if (r === 6 && c === 1) { cell.classList.add('path-red'); cell.innerHTML = '<i class="fa-solid fa-arrow-right"></i>'; }
            else if (r === 1 && c === 8) { cell.classList.add('path-green'); cell.innerHTML = '<i class="fa-solid fa-arrow-down"></i>'; }
            else if (r === 8 && c === 13) { cell.classList.add('path-yellow'); cell.innerHTML = '<i class="fa-solid fa-arrow-left"></i>'; }
            else if (r === 13 && c === 6) { cell.classList.add('path-blue'); cell.innerHTML = '<i class="fa-solid fa-arrow-up"></i>'; }
            // Colored Home paths
            else if (r === 7 && c >= 1 && c <= 5) cell.classList.add('path-red');
            else if (c === 7 && r >= 1 && r <= 5) cell.classList.add('path-green');
            else if (r === 7 && c >= 9 && c <= 13) cell.classList.add('path-yellow');
            else if (c === 7 && r >= 9 && r <= 13) cell.classList.add('path-blue');
            // Star Safe Cells
            else if ((r === 6 && c === 2) || (r === 2 && c === 8) || (r === 8 && c === 12) || (r === 12 && c === 6) ||
                     (r === 8 && c === 2) || (r === 2 && c === 6) || (r === 6 && c === 12) || (r === 12 && c === 8)) {
                cell.classList.add('star-cell');
                cell.innerHTML = '<i class="fa-solid fa-star"></i>';
            }

            board.appendChild(cell);
        }
    }
}

// Render Default Gotis into all 16 base pockets
function renderDefaultTokens() {
    document.querySelectorAll('.ludo-token').forEach(el => el.remove());

    const colors = ['red', 'green', 'yellow', 'blue'];
    colors.forEach(col => {
        for (let i = 0; i < 4; i++) {
            const pocket = document.getElementById(`pocket-${col}-${i}`);
            if (pocket) {
                const token = document.createElement('div');
                token.className = `ludo-token token-${col}`;
                token.id = `token-${col}-${i}`;
                token.innerHTML = '<i class="fa-solid fa-chess-pawn"></i>';
                pocket.appendChild(token);
            }
        }
    });
}

// Initialize View on Tab Switch or Page Load
function initLudoView() {
    const board = document.getElementById('ludo-board-grid');
    if (!board) return;

    if (!document.getElementById('pocket-red-0')) {
        buildLudoBoardDOM();
    }

    if (activeLudoRoom && activeLudoRoom.status === 'playing') {
        renderLudoRoomState();
    } else {
        renderDefaultTokens();
        updateLudoPrizePreview();
    }
}

// Start Ludo Real-Money Matchmaking
async function startLudoMatchmaking() {
    if (!currentUser) return openAuthModal('login');
    if (currentUser.balance < currentLudoFee) {
        showToast('Insufficient balance! Please recharge to play Ludo.', 'error');
        switchTab('recharge');
        return;
    }

    const startBtn = document.getElementById('ludo-start-btn');
    if (startBtn) {
        startBtn.disabled = true;
        startBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Finding Opponent...';
    }

    try {
        const res = await fetch('/api/ludo/match', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: currentLudoMode, entry_fee: currentLudoFee })
        });
        const data = await res.json();

        if (data.status === 'success') {
            isLudoPracticeMode = false;
            activeLudoRoom = data.room;
            currentUser.balance -= currentLudoFee;
            updateUserUI();

            showToast(data.message, 'success');
            renderLudoRoomState();
        } else {
            if (startBtn) {
                startBtn.disabled = false;
                startBtn.innerHTML = '<i class="fa-solid fa-play"></i> START MATCH';
            }
            showToast(data.message || 'Matchmaking failed', 'error');
        }
    } catch (e) {
        if (startBtn) {
            startBtn.disabled = false;
            startBtn.innerHTML = '<i class="fa-solid fa-play"></i> START MATCH';
        }
        showToast('Network error while matching', 'error');
    }
}

// Start Free Practice Match against Smart AI
function startLudoPractice() {
    isLudoPracticeMode = true;
    practiceCanRoll = true;
    practiceDiceVal = null;
    humanLegalTokens = [];

    const is4P = (currentLudoMode === '4p');
    const players = [
        { user_id: 'you', name: 'You', color: 'red', is_bot: false, tokens: [0, 0, 0, 0], finished_count: 0 }
    ];

    if (is4P) {
        players.push({ user_id: 'bot_green', name: 'Green_Bot', color: 'green', is_bot: true, tokens: [0, 0, 0, 0], finished_count: 0 });
        players.push({ user_id: 'bot_yellow', name: 'Yellow_Bot', color: 'yellow', is_bot: true, tokens: [0, 0, 0, 0], finished_count: 0 });
        players.push({ user_id: 'bot_blue', name: 'Blue_Bot', color: 'blue', is_bot: true, tokens: [0, 0, 0, 0], finished_count: 0 });
    } else {
        players.push({ user_id: 'bot_yellow', name: 'Smart_Bot', color: 'yellow', is_bot: true, tokens: [0, 0, 0, 0], finished_count: 0 });
    }

    activeLudoRoom = {
        room_id: 'PRACTICE_' + Math.floor(Math.random() * 9000 + 1000),
        mode: currentLudoMode,
        entry_fee: 0,
        players: players,
        current_turn_color: 'red',
        current_dice: null,
        can_roll: true,
        status: 'playing',
        is_practice: true
    };

    showToast('Practice Match Started against AI Bot! Tap ROLL DICE to begin.', 'info');
    renderLudoRoomState();
}

function leaveLudoMatch() {
    if (activeLudoRoom && activeLudoRoom.status === 'playing') {
        if (!confirm('Leave current Ludo match?')) return;
    }
    activeLudoRoom = null;
    isLudoPracticeMode = false;
    humanLegalTokens = [];

    const exitBtn = document.getElementById('ludo-exit-btn');
    if (exitBtn) exitBtn.style.display = 'none';

    const startBtn = document.getElementById('ludo-start-btn');
    if (startBtn) {
        startBtn.disabled = false;
        startBtn.innerHTML = '<i class="fa-solid fa-play"></i> START MATCH';
    }

    renderDefaultTokens();
    const statusMsg = document.getElementById('arena-status-msg');
    if (statusMsg) statusMsg.textContent = 'Tap ROLL DICE or START MATCH to play!';
}

// Render Board & 3D Goti Token Positions
function renderLudoRoomState() {
    if (!activeLudoRoom) {
        renderDefaultTokens();
        return;
    }

    const r = activeLudoRoom;
    const potEl = document.getElementById('ludo-active-pot');
    if (potEl) potEl.textContent = (r.entry_fee * r.players.length * 0.9).toFixed(2);

    const roomIdEl = document.getElementById('ludo-active-room-id');
    if (roomIdEl) roomIdEl.textContent = r.room_id.slice(0, 14);

    const exitBtn = document.getElementById('ludo-exit-btn');
    if (exitBtn) exitBtn.style.display = 'inline-block';

    const startBtn = document.getElementById('ludo-start-btn');
    if (startBtn) {
        if (r.status === 'playing') {
            startBtn.innerHTML = `<i class="fa-solid fa-gamepad text-success"></i> Playing Match`;
            startBtn.disabled = true;
        } else {
            startBtn.innerHTML = '<i class="fa-solid fa-play"></i> START MATCH';
            startBtn.disabled = false;
        }
    }

    // Toggle player cards according to 2P vs 4P
    const is4P = (r.mode === '4p' || r.players.length > 2);
    const greenCard = document.getElementById('pcard-green');
    const blueCard = document.getElementById('pcard-blue');
    if (greenCard) greenCard.style.display = is4P ? 'flex' : 'none';
    if (blueCard) blueCard.style.display = is4P ? 'flex' : 'none';

    // Update Player Cards
    const colors = ['red', 'green', 'yellow', 'blue'];
    colors.forEach(col => {
        const p = r.players.find(pl => pl.color === col);
        const card = document.getElementById(`pcard-${col}`);
        const nameEl = document.getElementById(`pname-${col}`);
        const turnEl = document.getElementById(`pturn-${col}`);
        if (!card) return;

        if (p) {
            if (nameEl) nameEl.textContent = p.is_bot ? p.name : `${p.name} (You)`;
            const isTurn = (r.current_turn_color === col && r.status === 'playing');
            card.classList.toggle('active', isTurn);
            if (turnEl) {
                turnEl.textContent = isTurn ? (p.is_bot ? 'Thinking / Rolling...' : 'Your Turn!') : 'Waiting...';
            }
        }
    });

    // Dice & Status Banner
    const statusMsg = document.getElementById('arena-status-msg');
    const rollBtn = document.getElementById('arena-roll-btn');

    if (r.status === 'finished') {
        const isWinner = r.winner && (r.winner.color === 'red' || (currentUser && r.winner.user_id === currentUser.id));
        if (statusMsg) {
            statusMsg.innerHTML = isWinner
                ? '<span class="text-success font-weight-bold"><i class="fa-solid fa-trophy"></i> VICTORY! YOU WON!</span>'
                : '<span class="text-danger font-weight-bold">GAME OVER! Opponent won.</span>';
        }
        if (rollBtn) rollBtn.disabled = true;
        if (isWinner && typeof confetti === 'function') {
            confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
        }
    } else if (r.current_turn_color === 'red') {
        if (r.can_roll) {
            if (statusMsg) statusMsg.textContent = 'Your turn! Tap ROLL DICE.';
            if (rollBtn) rollBtn.disabled = false;
        } else {
            if (statusMsg) statusMsg.textContent = `You rolled ${r.current_dice || ''}! Tap glowing Goti to move.`;
            if (rollBtn) rollBtn.disabled = true;
        }
    } else {
        const activeOpponent = r.players.find(p => p.color === r.current_turn_color);
        const oppName = activeOpponent ? activeOpponent.name : 'Opponent';
        if (statusMsg) statusMsg.textContent = `${oppName}'s turn... Rolling dice.`;
        if (rollBtn) rollBtn.disabled = true;
    }

    // Clear old tokens from board
    document.querySelectorAll('.ludo-token').forEach(el => el.remove());

    // 1. Place tokens for active players
    const activeColors = new Set();
    r.players.forEach(p => {
        activeColors.add(p.color);
        p.tokens.forEach((pos, idx) => {
            const token = document.createElement('div');
            token.className = `ludo-token token-${p.color}`;
            token.id = `token-${p.color}-${idx}`;
            token.innerHTML = '<i class="fa-solid fa-chess-pawn"></i>';

            // Check if human player and this token can move
            if (p.color === 'red' && humanLegalTokens.includes(idx)) {
                token.classList.add('can-move');
                token.onclick = (e) => {
                    e.stopPropagation();
                    if (isLudoPracticeMode) {
                        practiceMoveToken('red', idx);
                    } else {
                        humanMoveToken(idx);
                    }
                };
            }

            // Determine Target Container
            if (pos === 0) {
                // In home base pocket
                const pocket = document.getElementById(`pocket-${p.color}-${idx}`);
                if (pocket) pocket.appendChild(token);
            } else if (pos >= 1 && pos <= 51) {
                // On 52 outer track
                const absSq = (START_OFFSETS[p.color] + pos - 1) % 52;
                const [trRow, trCol] = TRACK_COORDINATES[absSq];
                const cell = document.getElementById(`grid-cell-${trRow}-${trCol}`);
                if (cell) cell.appendChild(token);
            } else if (pos >= 52 && pos <= 56) {
                // In colored home straight
                const homeIdx = pos - 52;
                const [hrRow, hrCol] = HOME_PATHS[p.color][homeIdx];
                const cell = document.getElementById(`grid-cell-${hrRow}-${hrCol}`);
                if (cell) cell.appendChild(token);
            } else if (pos === 57) {
                // In center home finish
                const center = document.getElementById('cell-center-home');
                if (center) center.appendChild(token);
            }
        });
    });

    // 2. For inactive colors in 2-player mode (green & blue), render resting tokens in yards!
    colors.forEach(col => {
        if (!activeColors.has(col)) {
            for (let i = 0; i < 4; i++) {
                const pocket = document.getElementById(`pocket-${col}-${i}`);
                if (pocket) {
                    const token = document.createElement('div');
                    token.className = `ludo-token token-${col} token-dimmed`;
                    token.id = `token-${col}-${i}`;
                    token.innerHTML = '<i class="fa-solid fa-chess-pawn"></i>';
                    pocket.appendChild(token);
                }
            }
        }
    });
}

function animateLudoDice(num) {
    const diceFace = document.getElementById('arena-dice-face');
    const diceVal = document.getElementById('arena-dice-val');
    const pips = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

    if (diceFace) {
        diceFace.classList.add('rolling');
        setTimeout(() => {
            diceFace.classList.remove('rolling');
            diceFace.textContent = pips[num - 1] || '🎲';
            if (diceVal) diceVal.textContent = `Rolled: ${num}`;
        }, 400);
    }
}

// Controller Dice Click Handler
function handleDiceClick() {
    if (!activeLudoRoom || activeLudoRoom.status !== 'playing') {
        const roll = Math.floor(Math.random() * 6) + 1;
        animateLudoDice(roll);
        const statusMsg = document.getElementById('arena-status-msg');
        if (statusMsg) {
            statusMsg.textContent = `You rolled ${roll}! Tap START MATCH or Practice to play!`;
        }
        return;
    }

    if (isLudoPracticeMode) {
        practiceRollDice();
    } else {
        humanRollDice();
    }
}

// Human Rolls Dice (Real Match)
async function humanRollDice() {
    if (!activeLudoRoom || activeLudoRoom.status !== 'playing') return;
    const btn = document.getElementById('arena-roll-btn');
    if (btn) btn.disabled = true;

    try {
        const res = await fetch(`/api/ludo/room/${activeLudoRoom.room_id}/roll`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        const data = await res.json();

        if (data.status === 'success') {
            animateLudoDice(data.dice);
            humanLegalTokens = data.legal_tokens || [];
            showToast(data.message, 'info');

            // If only 1 move available, auto-move after 0.5s for snappy gameplay
            if (humanLegalTokens.length === 1) {
                setTimeout(() => humanMoveToken(humanLegalTokens[0]), 500);
            }
        } else {
            showToast(data.message || 'Roll failed', 'error');
            if (btn) btn.disabled = false;
        }
    } catch (e) {
        if (btn) btn.disabled = false;
        showToast('Network error rolling dice', 'error');
    }
}

// Human Moves Selected Token (Real Match)
async function humanMoveToken(tokenIdx) {
    if (!activeLudoRoom || activeLudoRoom.status !== 'playing') return;
    humanLegalTokens = [];

    try {
        const res = await fetch(`/api/ludo/room/${activeLudoRoom.room_id}/move`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token_idx: tokenIdx })
        });
        const data = await res.json();
        if (data.status === 'success') {
            activeLudoRoom = data.room;
            renderLudoRoomState();
        } else {
            showToast(data.message || 'Move failed', 'error');
        }
    } catch (e) {
        showToast('Network error moving goti', 'error');
    }
}

// Practice Mode Logic
function practiceRollDice() {
    if (!activeLudoRoom || !activeLudoRoom.can_roll || activeLudoRoom.current_turn_color !== 'red') return;

    const dice = Math.floor(Math.random() * 6) + 1;
    activeLudoRoom.current_dice = dice;
    activeLudoRoom.can_roll = false;
    animateLudoDice(dice);

    const redPlayer = activeLudoRoom.players.find(p => p.color === 'red');
    const legal = [];
    redPlayer.tokens.forEach((pos, idx) => {
        if (pos === 0 && dice === 6) legal.push(idx);
        else if (pos > 0 && pos + dice <= 57) legal.push(idx);
    });

    humanLegalTokens = legal;
    renderLudoRoomState();

    if (legal.length === 0) {
        setTimeout(() => {
            practicePassTurn();
        }, 1200);
    } else if (legal.length === 1) {
        setTimeout(() => {
            practiceMoveToken('red', legal[0]);
        }, 600);
    }
}

function practiceMoveToken(color, tokenIdx) {
    if (!activeLudoRoom) return;
    const player = activeLudoRoom.players.find(p => p.color === color);
    if (!player) return;

    const dice = activeLudoRoom.current_dice;
    const curPos = player.tokens[tokenIdx];
    let newPos = curPos;

    if (curPos === 0 && dice === 6) {
        newPos = 1;
    } else if (curPos > 0 && curPos + dice <= 57) {
        newPos = curPos + dice;
    } else {
        return;
    }

    player.tokens[tokenIdx] = newPos;
    humanLegalTokens = [];

    // Check capture
    let extraTurn = (dice === 6);
    if (newPos >= 1 && newPos <= 51) {
        const absSq = (START_OFFSETS[color] + newPos - 1) % 52;
        if (!SAFE_INDICES.includes(absSq)) {
            activeLudoRoom.players.forEach(opp => {
                if (opp.color !== color) {
                    opp.tokens.forEach((opos, oidx) => {
                        if (opos >= 1 && opos <= 51) {
                            const oabs = (START_OFFSETS[opp.color] + opos - 1) % 52;
                            if (oabs === absSq) {
                                opp.tokens[oidx] = 0; // Cut back to base!
                                extraTurn = true;
                                showToast(`Goti captured! ${opp.color.toUpperCase()} sent back to yard!`, 'success');
                            }
                        }
                    });
                }
            });
        }
    }

    // Check Win
    if (newPos === 57) {
        player.finished_count = (player.finished_count || 0) + 1;
        extraTurn = true;
        if (player.finished_count >= 1) {
            activeLudoRoom.status = 'finished';
            activeLudoRoom.winner = player;
            renderLudoRoomState();
            return;
        }
    }

    activeLudoRoom.current_dice = null;
    activeLudoRoom.can_roll = true;

    if (!extraTurn) {
        practicePassTurn();
    } else {
        renderLudoRoomState();
        if (player.is_bot) {
            setTimeout(practiceBotTurn, 800);
        }
    }
}

function practicePassTurn() {
    if (!activeLudoRoom) return;
    const players = activeLudoRoom.players;
    const curIdx = players.findIndex(p => p.color === activeLudoRoom.current_turn_color);
    const nextIdx = (curIdx + 1) % players.length;

    activeLudoRoom.current_turn_color = players[nextIdx].color;
    activeLudoRoom.current_dice = null;
    activeLudoRoom.can_roll = true;
    humanLegalTokens = [];

    renderLudoRoomState();

    if (players[nextIdx].is_bot && activeLudoRoom.status === 'playing') {
        setTimeout(practiceBotTurn, 900);
    }
}

function practiceBotTurn() {
    if (!activeLudoRoom || activeLudoRoom.status !== 'playing') return;
    const botColor = activeLudoRoom.current_turn_color;
    const bot = activeLudoRoom.players.find(p => p.color === botColor);
    if (!bot || !bot.is_bot) return;

    const dice = Math.floor(Math.random() * 6) + 1;
    activeLudoRoom.current_dice = dice;
    activeLudoRoom.can_roll = false;
    animateLudoDice(dice);

    const legal = [];
    bot.tokens.forEach((pos, idx) => {
        if (pos === 0 && dice === 6) legal.push(idx);
        else if (pos > 0 && pos + dice <= 57) legal.push(idx);
    });

    if (legal.length === 0) {
        setTimeout(practicePassTurn, 1000);
    } else {
        // Choose best token (prefer moving out of base or forward)
        const chosen = legal[0];
        setTimeout(() => {
            practiceMoveToken(botColor, chosen);
        }, 800);
    }
}
