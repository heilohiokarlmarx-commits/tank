const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = 3000;

// Serve the index.html file
app.get('/', (req, res) => {
    res.sendFile(__dirname + '/index.html');
});

// Game State
const players = {};
let bullets = [];

io.on('connection', (socket) => {
    console.log(`Player connected: ${socket.id}`);

    // Initialize new player
    players[socket.id] = {
        x: Math.random() * 700 + 50,
        y: Math.random() * 500 + 50,
        angle: 0,
        color: `hsl(${Math.random() * 360}, 70%, 50%)`,
        score: 0
    };

    // Send initial state to the connected player
    socket.emit('init', socket.id);

    // Handle inputs from clients
    socket.on('playerInput', (input) => {
        const player = players[socket.id];
        if (!player) return;

        // Turn left/right
        if (input.left) player.angle -= 0.05;
        if (input.right) player.angle += 0.05;

        // Move forward/backward
        if (input.up) {
            player.x += Math.cos(player.angle) * 3;
            player.y += Math.sin(player.angle) * 3;
        }
        if (input.down) {
            player.x -= Math.cos(player.angle) * 2;
            player.y -= Math.sin(player.angle) * 2;
        }
    });

    // Handle shooting
    socket.on('shoot', () => {
        const player = players[socket.id];
        if (!player) return;

        bullets.push({
            id: socket.id,
            x: player.x + Math.cos(player.angle) * 20,
            y: player.y + Math.sin(player.angle) * 20,
            xv: Math.cos(player.angle) * 7,
            yv: Math.sin(player.angle) * 7,
            life: 60 // Bullet disappears after 60 frames
        });
    });

    // Handle disconnect
    socket.on('disconnect', () => {
        console.log(`Player disconnected: ${socket.id}`);
        delete players[socket.id];
    });
});

// Main Server Game Loop (60 FPS)
setInterval(() => {
    // Update bullets
    bullets = bullets.filter(bullet => {
        bullet.x += bullet.xv;
        bullet.y += bullet.yv;
        bullet.life--;

        // Check collision with other players
        for (let id in players) {
            if (id !== bullet.id) {
                const p = players[id];
                const dist = Math.hypot(bullet.x - p.x, bullet.y - p.y);
                if (dist < 20) { // Tank radius roughly 20
                    if (players[bullet.id]) players[bullet.id].score += 1; // Reward shooter
                    // Respawn hit player
                    p.x = Math.random() * 700 + 50;
                    p.y = Math.random() * 500 + 50;
                    return false; // Destroy bullet
                }
            }
        }

        return bullet.life > 0;
    });

    // Broadcast updated state to everyone
    io.emit('gameState', { players, bullets });
}, 1000 / 60);

server.listen(PORT, () => {
    console.log(`Tank game running on http://localhost:${PORT}`);
});