const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const admin = require('firebase-admin');

// 1. Initialize Firebase Admin
// Make sure to download your service account JSON from Firebase Console
const serviceAccount = require("./path-to-your-firebase-key.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  databaseURL: "https://your-database-name-default-rtdb.firebaseio.com/" // Replace with your RTDB URL
});

const db = admin.database();
const playersRef = db.ref("players");
const bulletsRef = db.ref("bullets");

const app = express();
const server = http.createServer(app);

// Enable CORS for your Vercel frontend client
const io = new Server(server, {
    cors: {
        origin: "https://tank-lilac.vercel.app", 
        methods: ["GET", "POST"]
    }
});

const PORT = process.env.PORT || 3000;

app.get('/', (req, res) => {
    res.sendFile(__dirname + '/index.html');
});

// 2. Listen to Firebase changes and stream them to all connected Socket.IO clients
// This replaces your server-side setInterval loop!
playersRef.on('value', (snapshot) => {
    const players = snapshot.val() || {};
    bulletsRef.once('value', (bulletSnapshot) => {
        const bullets = bulletSnapshot.val() || {};
        // Broadcast the real-time Firebase state to all sockets
        io.emit('gameState', { players, bullets: Object.values(bullets) });
    });
});

io.on('connection', (socket) => {
    console.log(`Player connected: ${socket.id}`);

    // 3. Initialize new player directly in Firebase
    const newPlayer = {
        x: Math.random() * 700 + 50,
        y: Math.random() * 500 + 50,
        angle: 0,
        color: `hsl(${Math.random() * 360}, 70%, 50%)`,
        score: 0
    };
    
    playersRef.child(socket.id).set(newPlayer);
    socket.emit('init', socket.id);

    // 4. Handle inputs by reading, modifying, and updating Firebase
    socket.on('playerInput', async (input) => {
        const playerSnap = await playersRef.child(socket.id).get();
        if (!playerSnap.exists()) return;
        
        const player = playerSnap.val();

        if (input.left) player.angle -= 0.05;
        if (input.right) player.angle += 0.05;

        if (input.up) {
            player.x += Math.cos(player.angle) * 3;
            player.y += Math.sin(player.angle) * 3;
        }
        if (input.down) {
            player.x -= Math.cos(player.angle) * 2;
            player.y -= Math.sin(player.angle) * 2;
        }

        // Save back to Firebase
        playersRef.child(socket.id).update(player);
    });

    // 5. Handle shooting
    socket.on('shoot', async () => {
        const playerSnap = await playersRef.child(socket.id).get();
        if (!playerSnap.exists()) return;

        const player = playerSnap.val();
        
        // Push a new bullet with a unique Firebase push ID
        const newBulletRef = bulletsRef.push();
        newBulletRef.set({
            id: socket.id,
            x: player.x + Math.cos(player.angle) * 20,
            y: player.y + Math.sin(player.angle) * 20,
            xv: Math.cos(player.angle) * 7,
            yv: Math.sin(player.angle) * 7,
            life: 60
        });
    });

    // 6. Handle disconnect - clean up Firebase
    socket.on('disconnect', () => {
        console.log(`Player disconnected: ${socket.id}`);
        playersRef.child(socket.id).remove();
    });
});

// 7. Bullet Physics Game Loop (Fires only to update bullets, decoupled from frame rate)
// In a serverless environment, this should ideally be handled entirely client-side, 
// but for a lightweight patch, we handle bullet lifecycle ticks here:
setInterval(async () => {
    const bulletsSnap = await bulletsRef.get();
    if (!bulletsSnap.exists()) return;

    const bullets = bulletsSnap.val();
    const playersSnap = await playersRef.get();
    const players = playersSnap.val() || {};

    for (let bulletId in bullets) {
        let bullet = bullets[bulletId];
        bullet.x += bullet.xv;
        bullet.y += bullet.yv;
        bullet.life--;

        let destroyed = false;

        if (bullet.life <= 0) {
            destroyed = true;
        } else {
            // Check collisions
            for (let pId in players) {
                if (pId !== bullet.id) {
                    const p = players[pId];
                    const dist = Math.hypot(bullet.x - p.x, bullet.y - p.y);
                    if (dist < 20) {
                        // Reward shooter
                        db.ref(`players/${bullet.id}/score`).transaction(currentScore => (currentScore || 0) + 1);
                        // Respawn player
                        playersRef.child(pId).update({
                            x: Math.random() * 700 + 50,
                            y: Math.random() * 500 + 50
                        });
                        destroyed = true;
                        break;
                    }
                }
            }
        }

        if (destroyed) {
            bulletsRef.child(bulletId).remove();
        } else {
            bulletsRef.child(bulletId).update(bullet);
        }
    }
}, 1000 / 30); // Lowered to 30 FPS to reduce Firebase heavy hitting

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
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
