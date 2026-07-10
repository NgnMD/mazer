/**
 * Mazer - Game Logic & Sound Engine
 * Designed with a relaxing, cute pastel aesthetic.
 */

// Sound Synthesizer via Web Audio API
class MazerSynth {
    constructor() {
        this.ctx = null;
        this.muted = false;
        this.bgmInterval = null;
        this.bgmNoteIndex = 0;

        // Gentle pentatonic scale in C Major / A Minor
        this.bgmNotes = [
            261.63, 293.66, 329.63, 392.00, 440.00, // C4, D4, E4, G4, A4
            523.25, 587.33, 659.25, 783.99, 880.00  // C5, D5, E5, G5, A5
        ];

        // Chord progressions (Soft and relaxing pads)
        // Cmaj9 -> Fmaj7 -> G6 -> Am7
        this.progressions = [
            [0, 2, 4, 7], // C4, E4, G4, C5
            [3, 5, 7, 9], // G4, A4, C5, D5
            [4, 6, 8, 0], // A4, B4, D5, G5
            [2, 4, 5, 8]  // E4, G4, A4, C5
        ];
    }

    init() {
        if (this.ctx) return;
        try {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
            this.startBgm();
        } catch (e) {
            console.error("Web Audio API not supported:", e);
        }
    }

    playTone(freq, type, duration, slideTo = 0, volume = 0.1) {
        if (!this.ctx || this.muted) return;
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

        if (slideTo > 0) {
            osc.frequency.exponentialRampToValueAtTime(slideTo, this.ctx.currentTime + duration);
        }

        gain.gain.setValueAtTime(volume, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start();
        osc.stop(this.ctx.currentTime + duration);
    }

    playCheckpoint() {
        this.playTone(392, 'sine', 0.1, 784, 0.08); // Sweet high chime
    }

    playRemove() {
        this.playTone(523.25, 'sine', 0.12, 196, 0.08); // Downward drop
    }

    playSqueak() {
        this.playTone(880, 'triangle', 0.06, 1200, 0.05); // High squeak
        setTimeout(() => this.playTone(987.77, 'triangle', 0.05, 1318.51, 0.04), 40);
    }

    playWin() {
        const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.50]; // Arpeggio C4 to C6
        notes.forEach((freq, idx) => {
            setTimeout(() => {
                this.playTone(freq, 'sine', 0.35, 0, 0.08);
            }, idx * 80);
        });
    }

    playFail() {
        this.playTone(180, 'triangle', 0.35, 90, 0.12); // Wobbly fail
    }

    startBgm() {
        if (this.bgmInterval) return;
        let measure = 0;
        let step = 0;

        this.bgmInterval = setInterval(() => {
            if (!this.ctx || this.muted) return;
            if (this.ctx.state === 'suspended') return;

            const progIdx = Math.floor(measure / 2) % this.progressions.length;
            const currentChord = this.progressions[progIdx];

            // Ambient background arpeggio notes (very soft)
            if (step % 2 === 0) {
                const noteOffset = currentChord[step % currentChord.length];
                const note = this.bgmNotes[noteOffset % this.bgmNotes.length];
                this.playTone(note, 'sine', 1.2, 0, 0.03); // very soft
            }

            // Cute tiny highlight chime occasionally
            if (step === 3 && Math.random() > 0.6) {
                const highlight = this.bgmNotes[5 + Math.floor(Math.random() * 4)];
                this.playTone(highlight, 'sine', 0.5, 0, 0.02);
            }

            step++;
            if (step >= 8) {
                step = 0;
                measure++;
            }
        }, 750); // Chill tempo (80 BPM)
    }

    toggleMute() {
        this.muted = !this.muted;
        if (this.muted) {
            document.getElementById('sound-icon').innerText = '🔇';
        } else {
            document.getElementById('sound-icon').innerText = '🔊';
            this.init();
        }
        return this.muted;
    }
}

const synth = new MazerSynth();

// Setup initial interaction to unlock Web Audio API
window.addEventListener('click', () => {
    synth.init();
    const toast = document.getElementById('audio-toast');
    if (toast) toast.classList.add('hidden');
}, { once: true });

// Show Audio Toast Initially
document.addEventListener('DOMContentLoaded', () => {
    const toast = document.getElementById('audio-toast');
    if (toast) toast.classList.remove('hidden');
});


// Game State and Settings
const STATE = {
    level: 1,
    gridSize: 9, // Start at 9x9 (always odd)
    grid: [],
    traps: [], // 2D array of booleans for trap cells
    start: { x: 1, y: 1 },
    end: { x: 7, y: 7 },
    checkpoints: [], // List of {x, y}
    idealRoute: [], // BFS path
    idealCorners: [], // Minimal turnpoints
    hoveredCell: null,
    mouse: {
        gridX: 1,
        gridY: 1,
        canvasX: 0,
        canvasY: 0,
        angle: 0,
        state: 'idle', // 'idle', 'running', 'celebrating'
        currentPathIndex: 0, // Path node index
        progress: 0 // Lerp progress [0, 1]
    },
    particles: [],
    confetti: [],
    gameLoopActive: true,
    lastTime: 0
};

// Canvas references
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const cellSize = 600; // Will be scaled based on grid size

// Initialize Game
function initGame() {
    // Scaling Grid size based on level
    // L1: 9x9, L2: 11x11, L3: 13x13, L4: 15x15, L5+: 17x17 (Max 25 for high complexity)
    STATE.gridSize = Math.min(9 + 2 * (STATE.level - 1), 25);

    // Generate Maze
    generateMaze(STATE.gridSize, STATE.gridSize);

    // Set Start/End
    STATE.start = { x: 1, y: 1 };
    STATE.end = { x: STATE.gridSize - 2, y: STATE.gridSize - 2 };

    // Generate Loops (Braid Maze) to make it more complex with multiple paths
    addBraidLoops();

    // Place Traps (Avoid Start, End, and adjacent cells; ensure solvable)
    placeTraps();

    // Reset Checkpoints and mouse state
    STATE.checkpoints = [];
    STATE.hoveredCell = null;

    STATE.mouse.gridX = STATE.start.x;
    STATE.mouse.gridY = STATE.start.y;
    STATE.mouse.canvasX = getCanvasPos(STATE.start.x);
    STATE.mouse.canvasY = getCanvasPos(STATE.start.y);
    STATE.mouse.angle = 0;
    STATE.mouse.state = 'idle';
    STATE.mouse.currentPathIndex = 0;
    STATE.mouse.progress = 0;

    STATE.particles = [];
    STATE.confetti = [];

    // Calculate shortest route and ideal turnpoints
    calculateIdealPath();

    // Update Stats UI
    updateUI();

    // Auto-pop help modal only on level 1
    if (STATE.level === 1) {
        document.getElementById('modal-help').classList.remove('hidden');
    }
}

// Open random walls to create loops and alternative paths
function addBraidLoops() {
    const width = STATE.gridSize;
    const height = STATE.gridSize;

    // The number of extra loops scales with the level and grid size
    const numLoops = Math.floor(width * height * 0.05) + Math.min(STATE.level, 10);
    let loopsAdded = 0;

    for (let attempt = 0; attempt < 500 && loopsAdded < numLoops; attempt++) {
        const x = Math.floor(Math.random() * (width - 2)) + 1;
        const y = Math.floor(Math.random() * (height - 2)) + 1;

        if (STATE.grid[x][y] === 1) {
            // It's a wall. Check if removing it connects two corridors
            const horizontalConnect = (STATE.grid[x - 1][y] === 0 && STATE.grid[x + 1][y] === 0);
            const verticalConnect = (STATE.grid[x][y - 1] === 0 && STATE.grid[x][y + 1] === 0);

            if (horizontalConnect || verticalConnect) {
                STATE.grid[x][y] = 0;
                loopsAdded++;
            }
        }
    }
}

// Check if a path from Start to End exists without hitting any traps
function isMazeSolvable() {
    const queue = [[STATE.start]];
    const visited = new Set();
    visited.add(`${STATE.start.x},${STATE.start.y}`);

    while (queue.length > 0) {
        const path = queue.shift();
        const current = path[path.length - 1];

        if (current.x === STATE.end.x && current.y === STATE.end.y) {
            return true;
        }

        const dirs = [
            { x: 0, y: -1 },
            { x: 1, y: 0 },
            { x: 0, y: 1 },
            { x: -1, y: 0 }
        ];

        for (const dir of dirs) {
            const nx = current.x + dir.x;
            const ny = current.y + dir.y;
            if (nx >= 0 && nx < STATE.gridSize && ny >= 0 && ny < STATE.gridSize) {
                // Impassable if wall (1) or trap (true)
                if (STATE.grid[nx][ny] === 0 && (!STATE.traps[nx] || !STATE.traps[nx][ny]) && !visited.has(`${nx},${ny}`)) {
                    visited.add(`${nx},${ny}`);
                    queue.push([...path, { x: nx, y: ny }]);
                }
            }
        }
    }
    return false;
}

// Randomly place dangerous trap cells (Avoid start/end paths, ensure solvable)
function placeTraps() {
    const width = STATE.gridSize;
    const height = STATE.gridSize;

    // Initialize traps array
    STATE.traps = Array(width).fill(null).map(() => Array(height).fill(false));

    // Number of traps scales with level
    let trapCount = 0;
    if (STATE.level > 1) {
        trapCount = Math.min((STATE.level - 1) * 2, 20); // Scale up to 20 traps
    }

    if (trapCount === 0) return;

    // Gather all eligible corridor cells
    const eligibleCells = [];
    for (let x = 1; x < width - 1; x++) {
        for (let y = 1; y < height - 1; y++) {
            if (STATE.grid[x][y] === 0) {
                const isStartOrEnd = (x === STATE.start.x && y === STATE.start.y) || (x === STATE.end.x && y === STATE.end.y);
                const isNearStart = Math.abs(x - STATE.start.x) + Math.abs(y - STATE.start.y) <= 1;
                const isNearEnd = Math.abs(x - STATE.end.x) + Math.abs(y - STATE.end.y) <= 1;
                if (!isStartOrEnd && !isNearStart && !isNearEnd) {
                    eligibleCells.push({ x, y });
                }
            }
        }
    }

    // Shuffle eligible cells
    eligibleCells.sort(() => Math.random() - 0.5);

    // Try to place traps
    let placed = 0;
    for (const cell of eligibleCells) {
        if (placed >= trapCount) break;

        // Place trap temporarily
        STATE.traps[cell.x][cell.y] = true;

        // Verify solvability
        if (isMazeSolvable()) {
            placed++;
        } else {
            // Revert if it completely blocks the path
            STATE.traps[cell.x][cell.y] = false;
        }
    }
}

// Generate Maze using DFS Recursive Backtracking (Odd-Even Grid method)
function generateMaze(width, height) {
    // 1 = Wall, 0 = Corridor
    const grid = Array(width).fill(null).map(() => Array(height).fill(1));

    const stack = [];
    const startCell = { x: 1, y: 1 };
    grid[startCell.x][startCell.y] = 0;
    stack.push(startCell);

    while (stack.length > 0) {
        const current = stack[stack.length - 1];
        const neighbors = [];

        // Directions of step 2
        const dirs = [
            { dx: 0, dy: -2 },
            { dx: 2, dy: 0 },
            { dx: 0, dy: 2 },
            { dx: -2, dy: 0 }
        ];

        for (const dir of dirs) {
            const nx = current.x + dir.dx;
            const ny = current.y + dir.dy;

            if (nx > 0 && nx < width - 1 && ny > 0 && ny < height - 1) {
                if (grid[nx][ny] === 1) {
                    neighbors.push({ x: nx, y: ny, wallX: current.x + dir.dx / 2, wallY: current.y + dir.dy / 2 });
                }
            }
        }

        if (neighbors.length > 0) {
            // Pick a random unvisited neighbor
            const chosen = neighbors[Math.floor(Math.random() * neighbors.length)];

            // Carve path
            grid[chosen.wallX][chosen.wallY] = 0;
            grid[chosen.x][chosen.y] = 0;

            stack.push({ x: chosen.x, y: chosen.y });
        } else {
            stack.pop();
        }
    }

    // Guarantee start and end corridors are open
    grid[1][1] = 0;
    grid[width - 2][height - 2] = 0;

    STATE.grid = grid;
}

// Calculate the shortest pathway from Start to End using BFS
function calculateIdealPath() {
    const queue = [[STATE.start]];
    const visited = new Set();
    visited.add(`${STATE.start.x},${STATE.start.y}`);

    let pathFound = null;

    while (queue.length > 0) {
        const path = queue.shift();
        const current = path[path.length - 1];

        if (current.x === STATE.end.x && current.y === STATE.end.y) {
            pathFound = path;
            break;
        }

        const dirs = [
            { x: 0, y: -1 },
            { x: 1, y: 0 },
            { x: 0, y: 1 },
            { x: -1, y: 0 }
        ];

        for (const dir of dirs) {
            const nx = current.x + dir.x;
            const ny = current.y + dir.y;
            if (nx >= 0 && nx < STATE.gridSize && ny >= 0 && ny < STATE.gridSize) {
                // Must be corridor and NOT contain a trap
                if (STATE.grid[nx][ny] === 0 && !STATE.traps[nx][ny] && !visited.has(`${nx},${ny}`)) {
                    visited.add(`${nx},${ny}`);
                    queue.push([...path, { x: nx, y: ny }]);
                }
            }
        }
    }

    STATE.idealRoute = pathFound || [];

    // Find all corner turnpoints in the path
    // These represent the optimal locations for checkpoints
    STATE.idealCorners = [];
    if (STATE.idealRoute.length > 2) {
        for (let i = 1; i < STATE.idealRoute.length - 1; i++) {
            const prev = STATE.idealRoute[i - 1];
            const curr = STATE.idealRoute[i];
            const next = STATE.idealRoute[i + 1];

            const dx1 = curr.x - prev.x;
            const dy1 = curr.y - prev.y;
            const dx2 = next.x - curr.x;
            const dy2 = next.y - curr.y;

            // Direction shift means it's a corner turn
            if (dx1 !== dx2 || dy1 !== dy2) {
                STATE.idealCorners.push(curr);
            }
        }
    }

    // Target is number of turnpoints
    document.getElementById('checkpoints-target').innerText = STATE.idealCorners.length;
}

// Convert grid coordinate to Canvas layout pixel coordinate
function getCanvasPos(gridVal) {
    const sizeOfCell = canvas.width / STATE.gridSize;
    return gridVal * sizeOfCell + sizeOfCell / 2;
}

// Line of Sight verification: Check if straight line between cells crosses walls or traps
function hasLineOfSight(c1, c2) {
    if (c1.x !== c2.x && c1.y !== c2.y) return false; // Must be vertical or horizontal

    if (c1.x === c2.x) {
        // Vertical axis
        const startY = Math.min(c1.y, c2.y);
        const endY = Math.max(c1.y, c2.y);
        for (let y = startY; y <= endY; y++) {
            if (STATE.grid[c1.x][y] === 1) return false;
            if (STATE.traps[c1.x][y]) return false; // Blocked by a trap!
        }
    } else {
        // Horizontal axis
        const startX = Math.min(c1.x, c2.x);
        const endX = Math.max(c1.x, c2.x);
        for (let x = startX; x <= endX; x++) {
            if (STATE.grid[x][c1.y] === 1) return false;
            if (STATE.traps[x][c1.y]) return false; // Blocked by a trap!
        }
    }
    return true;
}

// Get the full detailed corridor path connecting our checkpoints
// A path list is valid if Start -> Checkpoint[0] -> ... -> Checkpoint[N] -> End
// all have clear straight lines of sight.
function validateAndGetFullRoute() {
    if (STATE.checkpoints.length === 0) {
        // Check if there is direct Line of Sight from Start to End directly
        if (hasLineOfSight(STATE.start, STATE.end)) {
            return [STATE.start, STATE.end];
        }
        return null;
    }

    const route = [STATE.start, ...STATE.checkpoints, STATE.end];

    for (let i = 0; i < route.length - 1; i++) {
        if (!hasLineOfSight(route[i], route[i + 1])) {
            return null; // A segment is blocked!
        }
    }

    return route;
}

// Update DOM elements
function updateUI() {
    document.getElementById('level-display').innerText = STATE.level;
    document.getElementById('checkpoints-used').innerText = STATE.checkpoints.length;

    const target = STATE.idealCorners.length;
    document.getElementById('checkpoints-target').innerText = target;

    // Star rating system
    // 3 Stars: <= target checkpoints
    // 2 Stars: <= target + 2 checkpoints
    // 1 Star: > target + 2 checkpoints
    let stars = "⭐";
    if (STATE.checkpoints.length <= target) {
        stars = "⭐⭐⭐";
    } else if (STATE.checkpoints.length <= target + 2) {
        stars = "⭐⭐";
    }

    document.getElementById('rating-display').innerText = stars;

    // Check if path is valid
    const fullRoute = validateAndGetFullRoute();
    const btnRun = document.getElementById('btn-run');
    const statusText = document.getElementById('connection-status-text');

    if (fullRoute) {
        btnRun.disabled = false;
        statusText.innerText = "Ready!";
        statusText.className = "stat-value connection-status connected";
    } else {
        btnRun.disabled = true;
        statusText.innerText = "Disconnected";
        statusText.className = "stat-value connection-status disconnected";
    }
}


// Particle generator for wiggling effects
function spawnParticle(x, y, color) {
    STATE.particles.push({
        x: x,
        y: y,
        vx: (Math.random() - 0.5) * 1.5,
        vy: (Math.random() - 0.5) * 1.5,
        size: Math.random() * 5 + 3,
        alpha: 1,
        color: color
    });
}

// Confetti burst for clear screen
function spawnConfetti() {
    const colors = ['#ff9aa2', '#ffb7b2', '#ffdac1', '#e2f0cb', '#b5eed7', '#c7ceea'];
    for (let i = 0; i < 150; i++) {
        STATE.confetti.push({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height - 20,
            vx: (Math.random() - 0.5) * 8,
            vy: Math.random() * -6 - 4,
            gravity: 0.15,
            size: Math.random() * 8 + 6,
            rotation: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() - 0.5) * 0.2,
            color: colors[Math.floor(Math.random() * colors.length)],
            alpha: 1
        });
    }
}


// Main Game Canvas Rendering Engine
function render(timestamp) {
    if (!STATE.gameLoopActive) return;

    const delta = timestamp - STATE.lastTime;
    STATE.lastTime = timestamp;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const sizeOfCell = canvas.width / STATE.gridSize;

    // 1. Draw Maze Background Corridors & Walls
    for (let x = 0; x < STATE.gridSize; x++) {
        for (let y = 0; y < STATE.gridSize; y++) {
            const px = x * sizeOfCell;
            const py = y * sizeOfCell;

            if (STATE.grid[x][y] === 1) {
                // Wall - soft mauve color with rounded edges
                ctx.fillStyle = '#d8d1e4';

                // Draw rounded rectangles for cute walls
                const padding = 2;
                const r = 8; // roundedness
                ctx.beginPath();
                ctx.roundRect(px + padding, py + padding, sizeOfCell - padding * 2, sizeOfCell - padding * 2, r);
                ctx.fill();
            } else {
                // Corridor - crisp clean white
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(px, py, sizeOfCell, sizeOfCell);
            }
        }
    }

    // 1b. Draw Traps
    for (let x = 0; x < STATE.gridSize; x++) {
        for (let y = 0; y < STATE.gridSize; y++) {
            if (STATE.traps && STATE.traps[x] && STATE.traps[x][y]) {
                const cx = getCanvasPos(x);
                const cy = getCanvasPos(y);
                drawTrap(cx, cy, sizeOfCell);
            }
        }
    }

    // 2. Draw Start/End visual pads
    const startX = getCanvasPos(STATE.start.x);
    const startY = getCanvasPos(STATE.start.y);
    const endX = getCanvasPos(STATE.end.x);
    const endY = getCanvasPos(STATE.end.y);

    // Greenish target pad for Start
    ctx.fillStyle = 'rgba(181, 238, 215, 0.4)';
    ctx.beginPath();
    ctx.arc(startX, startY, sizeOfCell * 0.4, 0, Math.PI * 2);
    ctx.fill();

    // Pinkish target pad for End
    ctx.fillStyle = 'rgba(255, 183, 178, 0.4)';
    ctx.beginPath();
    ctx.arc(endX, endY, sizeOfCell * 0.4, 0, Math.PI * 2);
    ctx.fill();

    // 3. Draw Checkpoint Lines
    const validRoute = validateAndGetFullRoute();

    if (STATE.checkpoints.length > 0 || STATE.hoveredCell) {
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        let pathPoints = [STATE.start, ...STATE.checkpoints];

        // Draw validated existing checkpoint lines
        for (let i = 0; i < pathPoints.length - 1; i++) {
            const p1 = pathPoints[i];
            const p2 = pathPoints[i + 1];

            ctx.beginPath();
            ctx.moveTo(getCanvasPos(p1.x), getCanvasPos(p1.y));
            ctx.lineTo(getCanvasPos(p2.x), getCanvasPos(p2.y));

            // Check segment validation
            if (hasLineOfSight(p1, p2)) {
                ctx.strokeStyle = '#ff9aa2'; // Pastel Pink (Valid Route)
                ctx.setLineDash([]);
                // Add outer shadow/glow
                ctx.shadowBlur = 8;
                ctx.shadowColor = 'rgba(255, 154, 162, 0.5)';
            } else {
                ctx.strokeStyle = '#ffccd5'; // Soft Red Dash (Invalid)
                ctx.setLineDash([8, 8]);
                ctx.shadowBlur = 0;
            }
            ctx.stroke();
            ctx.shadowBlur = 0; // Reset shadow
            ctx.setLineDash([]);
        }

        // Add final connection to finish if valid
        if (validRoute) {
            const p1 = pathPoints[pathPoints.length - 1];
            const p2 = STATE.end;
            ctx.beginPath();
            ctx.moveTo(getCanvasPos(p1.x), getCanvasPos(p1.y));
            ctx.lineTo(getCanvasPos(p2.x), getCanvasPos(p2.y));
            ctx.strokeStyle = '#ff9aa2';
            ctx.shadowBlur = 8;
            ctx.shadowColor = 'rgba(255, 154, 162, 0.5)';
            ctx.stroke();
            ctx.shadowBlur = 0;
        }

        // Draw hover preview line
        if (STATE.hoveredCell && STATE.mouse.state === 'idle') {
            const lastNode = pathPoints[pathPoints.length - 1];
            ctx.beginPath();
            ctx.moveTo(getCanvasPos(lastNode.x), getCanvasPos(lastNode.y));
            ctx.lineTo(getCanvasPos(STATE.hoveredCell.x), getCanvasPos(STATE.hoveredCell.y));

            if (hasLineOfSight(lastNode, STATE.hoveredCell)) {
                ctx.strokeStyle = 'rgba(168, 226, 207, 0.8)'; // Mint Green (Valid preview)
                ctx.setLineDash([5, 5]);
            } else {
                ctx.strokeStyle = 'rgba(255, 183, 178, 0.6)'; // Pastel Red (Blocked preview)
                ctx.setLineDash([5, 5]);
            }
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }

    // 4. Draw Checkpoint nodes (glowing stars/seeds)
    STATE.checkpoints.forEach((cp, idx) => {
        const cx = getCanvasPos(cp.x);
        const cy = getCanvasPos(cp.y);
        const pulse = Math.sin(Date.now() / 150 + idx) * 2;

        drawStar(cx, cy, 5, sizeOfCell * 0.22 + pulse, sizeOfCell * 0.1 + pulse / 2, '#fdf1a9', '#fbe976');
    });

    // Draw hover checkpoint preview
    if (STATE.hoveredCell && STATE.mouse.state === 'idle') {
        const lastNode = STATE.checkpoints.length > 0 ? STATE.checkpoints[STATE.checkpoints.length - 1] : STATE.start;
        const valid = hasLineOfSight(lastNode, STATE.hoveredCell);

        const cx = getCanvasPos(STATE.hoveredCell.x);
        const cy = getCanvasPos(STATE.hoveredCell.y);
        ctx.fillStyle = valid ? 'rgba(168, 226, 207, 0.5)' : 'rgba(255, 183, 178, 0.5)';
        ctx.beginPath();
        ctx.arc(cx, cy, sizeOfCell * 0.15, 0, Math.PI * 2);
        ctx.fill();
    }

    // 5. Draw Cheese (breathing/floating animation)
    const cheesePulse = Math.sin(Date.now() / 250) * 3;
    const cheeseAngle = (Date.now() / 2000) % (Math.PI * 2);
    drawCheese(endX, endY + Math.sin(Date.now() / 400) * 2, sizeOfCell * 0.5 + cheesePulse, cheeseAngle);

    // 6. Draw Particles
    drawParticles();

    // 7. Update Mouse Character physics & render
    updateMousePhysics(delta);
    drawMouse();

    // 8. Draw Confetti (if level complete)
    drawConfetti();

    requestAnimationFrame(render);
}

// Draw a beautiful custom star for checkpoints
function drawStar(cx, cy, spikes, outerRadius, innerRadius, fillStyle, strokeStyle) {
    let rot = Math.PI / 2 * 3;
    let x = cx;
    let y = cy;
    let step = Math.PI / spikes;

    ctx.beginPath();
    ctx.moveTo(cx, cy - outerRadius);
    for (let i = 0; i < spikes; i++) {
        x = cx + Math.cos(rot) * outerRadius;
        y = cy + Math.sin(rot) * outerRadius;
        ctx.lineTo(x, y);
        rot += step;

        x = cx + Math.cos(rot) * innerRadius;
        y = cy + Math.sin(rot) * innerRadius;
        ctx.lineTo(x, y);
        rot += step;
    }
    ctx.lineTo(cx, cy - outerRadius);
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = strokeStyle;
    ctx.stroke();
}

// Draw a cute triangular Cheese wedge
function drawCheese(cx, cy, size, angle) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    const r = size / 2;
    ctx.fillStyle = '#ffdf7a'; // Golden cheese color
    ctx.strokeStyle = '#fbc02d';
    ctx.lineWidth = 3;

    // Draw 3D-ish cheese wedge (Triangle)
    ctx.beginPath();
    ctx.moveTo(-r, r);
    ctx.lineTo(r, r);
    ctx.lineTo(0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Draw hole details
    ctx.fillStyle = '#fbc02d';
    const holes = [
        { x: -r * 0.2, y: r * 0.3, size: r * 0.15 },
        { x: r * 0.3, y: r * 0.5, size: r * 0.1 },
        { x: 0, y: -r * 0.1, size: r * 0.12 }
    ];

    holes.forEach(hole => {
        ctx.beginPath();
        ctx.arc(hole.x, hole.y, hole.size, 0, Math.PI * 2);
        ctx.fill();
    });

    ctx.restore();
}

// Draw a cute, animated pastel spike trap
function drawTrap(cx, cy, size) {
    const r = size * 0.32;
    const pulse = Math.sin(Date.now() / 120) * 1.5;

    ctx.save();
    ctx.translate(cx, cy);

    // Outer warning indicator ring
    ctx.fillStyle = 'rgba(255, 178, 178, 0.35)';
    ctx.beginPath();
    ctx.arc(0, 0, r + 4 + pulse, 0, Math.PI * 2);
    ctx.fill();

    // Inner trap body (pastel red/coral)
    ctx.fillStyle = '#ff9aa2';
    ctx.strokeStyle = '#ffa6c9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r + pulse * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Draw rotating spikes
    ctx.fillStyle = '#ff6b6b';
    const spikeCount = 6;
    for (let i = 0; i < spikeCount; i++) {
        const angle = (i * Math.PI * 2) / spikeCount + (Date.now() / 1200);
        ctx.save();
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(-3, -r);
        ctx.lineTo(3, -r);
        ctx.lineTo(0, -r - 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    // Exclamation mark warning in the center
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px Fredoka';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 0);

    ctx.restore();
}

// Procedural rendering of the cute Mouse character
function drawMouse() {
    const mx = STATE.mouse.canvasX;
    const my = STATE.mouse.canvasY;
    const sizeOfCell = canvas.width / STATE.gridSize;
    const size = sizeOfCell * 0.45;

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(STATE.mouse.angle);

    // Breathing/running scale deformation
    let scaleX = 1;
    let scaleY = 1;
    if (STATE.mouse.state === 'running') {
        // Squish-stretch oscillation based on progress
        const bounce = Math.sin(Date.now() / 60) * 0.15;
        scaleX = 1 + bounce;
        scaleY = 1 - bounce;
    } else if (STATE.mouse.state === 'celebrating') {
        // Jumps and stretches
        scaleY = 1.2 + Math.sin(Date.now() / 50) * 0.2;
        scaleX = 0.9 - Math.sin(Date.now() / 50) * 0.1;
    } else {
        // Soft idle breathing
        scaleY = 1 + Math.sin(Date.now() / 250) * 0.03;
    }
    ctx.scale(scaleX, scaleY);

    // 1. Draw Tail (wiggle when moving)
    ctx.strokeStyle = '#ffa6c9';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-size * 0.4, 0);
    const wiggle = STATE.mouse.state === 'running' ? Math.sin(Date.now() / 40) * 12 : Math.sin(Date.now() / 200) * 4;
    ctx.quadraticCurveTo(-size * 0.9, wiggle, -size * 1.2, wiggle * 0.5);
    ctx.stroke();

    // 2. Draw Body (Peach pink egg shape)
    ctx.fillStyle = '#ffdac1'; // Peach
    ctx.strokeStyle = '#ffbca5';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.5, size * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 3. Draw Inner & Outer Ears
    const earOffset = size * 0.28;
    const earRadius = size * 0.25;

    // Left Ear
    ctx.fillStyle = '#ffdac1';
    ctx.beginPath();
    ctx.arc(earOffset, -earOffset, earRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Inner left ear (dark pink)
    ctx.fillStyle = '#ffb7b2';
    ctx.beginPath();
    ctx.arc(earOffset, -earOffset, earRadius * 0.6, 0, Math.PI * 2);
    ctx.fill();

    // Right Ear
    ctx.fillStyle = '#ffdac1';
    ctx.beginPath();
    ctx.arc(earOffset, earOffset, earRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Inner right ear (dark pink)
    ctx.fillStyle = '#ffb7b2';
    ctx.beginPath();
    ctx.arc(earOffset, earOffset, earRadius * 0.6, 0, Math.PI * 2);
    ctx.fill();

    // 4. Eyes
    ctx.fillStyle = '#5d536a'; // Dark purple eyes
    // Blink animation
    const isBlinking = (Math.floor(Date.now() / 3000) % 2 === 0) && (Math.floor(Date.now() / 100) % 15 === 0);
    if (!isBlinking) {
        ctx.beginPath();
        ctx.arc(size * 0.22, -size * 0.12, 3, 0, Math.PI * 2);
        ctx.arc(size * 0.22, size * 0.12, 3, 0, Math.PI * 2);
        ctx.fill();
    } else {
        // Draw line for closed eye
        ctx.strokeStyle = '#5d536a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(size * 0.18, -size * 0.12);
        ctx.lineTo(size * 0.26, -size * 0.12);
        ctx.moveTo(size * 0.18, size * 0.12);
        ctx.lineTo(size * 0.26, size * 0.12);
        ctx.stroke();
    }

    // 5. Whiskers
    ctx.strokeStyle = '#8d839c';
    ctx.lineWidth = 1;
    // Left side whiskers
    ctx.beginPath();
    ctx.moveTo(size * 0.35, -size * 0.05);
    ctx.lineTo(size * 0.55, -size * 0.15);
    ctx.moveTo(size * 0.35, -size * 0.02);
    ctx.lineTo(size * 0.6, -size * 0.02);
    // Right side whiskers
    ctx.moveTo(size * 0.35, size * 0.05);
    ctx.lineTo(size * 0.55, size * 0.15);
    ctx.moveTo(size * 0.35, size * 0.02);
    ctx.lineTo(size * 0.6, size * 0.02);
    ctx.stroke();

    // 6. Cute Nose
    ctx.fillStyle = '#ffa6c9';
    ctx.beginPath();
    ctx.arc(size * 0.48, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

// Mouse movement interpolation along checkpoints
function updateMousePhysics(delta) {
    if (STATE.mouse.state !== 'running') return;

    const fullRoute = validateAndGetFullRoute();
    if (!fullRoute) {
        STATE.mouse.state = 'idle';
        updateUI();
        return;
    }

    // Current route node segments
    const currentIdx = STATE.mouse.currentPathIndex;
    if (currentIdx >= fullRoute.length - 1) {
        // Finished! Trigger victory
        STATE.mouse.state = 'celebrating';
        synth.playWin();
        spawnConfetti();

        // Show success modal after short delay
        setTimeout(() => {
            document.getElementById('win-checkpoints-used').innerText = STATE.checkpoints.length;
            const target = STATE.idealCorners.length;
            document.getElementById('win-checkpoints-target').innerText = target;

            let stars = "⭐";
            if (STATE.checkpoints.length <= target) {
                stars = "⭐⭐⭐";
            } else if (STATE.checkpoints.length <= target + 2) {
                stars = "⭐⭐";
            }
            document.getElementById('win-stars-display').innerText = stars;
            document.getElementById('modal-win').classList.remove('hidden');
        }, 1000);
        return;
    }

    const p1 = fullRoute[currentIdx];
    const p2 = fullRoute[currentIdx + 1];

    const x1 = getCanvasPos(p1.x);
    const y1 = getCanvasPos(p1.y);
    const x2 = getCanvasPos(p2.x);
    const y2 = getCanvasPos(p2.y);

    // Travel speed (cells per frame relative)
    const speed = 0.08; // Adjust speed here
    STATE.mouse.progress += speed;

    if (STATE.mouse.progress >= 1) {
        STATE.mouse.progress = 0;
        STATE.mouse.currentPathIndex++;

        STATE.mouse.gridX = p2.x;
        STATE.mouse.gridY = p2.y;
        STATE.mouse.canvasX = x2;
        STATE.mouse.canvasY = y2;

        // Play cute step sound
        synth.playSqueak();
    } else {
        // Lerp position
        STATE.mouse.canvasX = x1 + (x2 - x1) * STATE.mouse.progress;
        STATE.mouse.canvasY = y1 + (y2 - y1) * STATE.mouse.progress;

        // Set facing direction angle
        STATE.mouse.angle = Math.atan2(y2 - y1, x2 - x1);
    }

    // Spawn particle trail
    if (Math.random() > 0.4) {
        spawnParticle(STATE.mouse.canvasX, STATE.mouse.canvasY, '#ffb7b2');
    }
}

// Draw running particles
function drawParticles() {
    for (let i = STATE.particles.length - 1; i >= 0; i--) {
        const p = STATE.particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.alpha -= 0.04;
        p.size *= 0.95;

        if (p.alpha <= 0 || p.size < 0.5) {
            STATE.particles.splice(i, 1);
            continue;
        }

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

// Draw celebration confetti
function drawConfetti() {
    for (let i = STATE.confetti.length - 1; i >= 0; i--) {
        const c = STATE.confetti[i];
        c.vy += c.gravity;
        c.x += c.vx;
        c.y += c.vy;
        c.rotation += c.rotSpeed;
        c.alpha -= 0.01;

        if (c.y > canvas.height || c.alpha <= 0) {
            STATE.confetti.splice(i, 1);
            continue;
        }

        ctx.save();
        ctx.globalAlpha = c.alpha;
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rotation);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.size / 2, -c.size / 2, c.size, c.size);
        ctx.restore();
    }
}


// Event Handlers for game canvas interaction
canvas.addEventListener('click', (e) => {
    if (STATE.mouse.state !== 'idle') return; // Cannot place while running/celebrating

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Scale matching because of canvas dynamic styling scaling
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const canvasX = x * scaleX;
    const canvasY = y * scaleY;

    const sizeOfCell = canvas.width / STATE.gridSize;
    const gridX = Math.floor(canvasX / sizeOfCell);
    const gridY = Math.floor(canvasY / sizeOfCell);

    // Make sure we are within safe boundaries
    if (gridX <= 0 || gridX >= STATE.gridSize - 1 || gridY <= 0 || gridY >= STATE.gridSize - 1) return;

    // Must click inside a corridor (0)
    if (STATE.grid[gridX][gridY] !== 0) return;

    // Cannot click on a trap cell
    if (STATE.traps && STATE.traps[gridX] && STATE.traps[gridX][gridY]) return;

    // Start and End nodes cannot be checkpoints
    if ((gridX === STATE.start.x && gridY === STATE.start.y) || (gridX === STATE.end.x && gridY === STATE.end.y)) return;

    // Check if cell is already in the list
    const existingIndex = STATE.checkpoints.findIndex(cp => cp.x === gridX && cp.y === gridY);

    if (existingIndex !== -1) {
        // Clicked existing checkpoint -> Remove it and all checkpoints after it
        STATE.checkpoints.splice(existingIndex);
        synth.playRemove();
    } else {
        // Check if there is space
        // Max limit of checkpoints = target * 2 + 3 to prevent memory overload
        const maxAllowed = STATE.idealCorners.length * 2 + 5;
        if (STATE.checkpoints.length >= maxAllowed) {
            showCanvasMessage("Too many checkpoints! Clear or place closer.");
            return;
        }

        // Add new checkpoint
        STATE.checkpoints.push({ x: gridX, y: gridY });
        synth.playCheckpoint();
    }

    updateUI();
});

// Capture hover coordinates to render guidelines
canvas.addEventListener('mousemove', (e) => {
    if (STATE.mouse.state !== 'idle') {
        STATE.hoveredCell = null;
        return;
    }

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const canvasX = x * scaleX;
    const canvasY = y * scaleY;

    const sizeOfCell = canvas.width / STATE.gridSize;
    const gridX = Math.floor(canvasX / sizeOfCell);
    const gridY = Math.floor(canvasY / sizeOfCell);

    if (gridX > 0 && gridX < STATE.gridSize - 1 && gridY > 0 && gridY < STATE.gridSize - 1) {
        if (STATE.grid[gridX][gridY] === 0) {
            // Check if it is start/end
            if ((gridX === STATE.start.x && gridY === STATE.start.y) || (gridX === STATE.end.x && gridY === STATE.end.y)) {
                STATE.hoveredCell = null;
            } else {
                STATE.hoveredCell = { x: gridX, y: gridY };
            }
            return;
        }
    }

    STATE.hoveredCell = null;
});

// Clear hover when leaving canvas
canvas.addEventListener('mouseleave', () => {
    STATE.hoveredCell = null;
});

// Show visual toaster on top of canvas for hints
let overlayTimeout = null;
function showCanvasMessage(msg) {
    const overlay = document.getElementById('canvas-overlay');
    const msgEl = document.getElementById('overlay-message');
    msgEl.innerText = msg;
    overlay.classList.remove('hidden');

    if (overlayTimeout) clearTimeout(overlayTimeout);
    overlayTimeout = setTimeout(() => {
        overlay.classList.add('hidden');
    }, 2500);
}


// Event binds for buttons
document.getElementById('btn-run').addEventListener('click', () => {
    if (STATE.mouse.state !== 'idle') return;

    const route = validateAndGetFullRoute();
    if (route) {
        STATE.mouse.state = 'running';
        STATE.mouse.currentPathIndex = 0;
        STATE.mouse.progress = 0;
        synth.playSqueak();
    } else {
        synth.playFail();
    }
});

document.getElementById('btn-clear').addEventListener('click', () => {
    if (STATE.mouse.state !== 'idle') return;
    STATE.checkpoints = [];
    synth.playRemove();
    updateUI();
});

document.getElementById('btn-new-maze').addEventListener('click', () => {
    if (STATE.mouse.state === 'running') return;
    initGame();
});

document.getElementById('btn-toggle-sound').addEventListener('click', () => {
    synth.toggleMute();
});

// Help Modals Binds
document.getElementById('btn-help').addEventListener('click', () => {
    document.getElementById('modal-help').classList.remove('hidden');
});

document.getElementById('btn-close-help').addEventListener('click', () => {
    document.getElementById('modal-help').classList.add('hidden');
});

// Success Modals next level trigger
document.getElementById('btn-next-level').addEventListener('click', () => {
    document.getElementById('modal-win').classList.add('hidden');
    STATE.level++;
    initGame();
});


// Start Animation loops
STATE.lastTime = performance.now();
initGame();
requestAnimationFrame(render);
