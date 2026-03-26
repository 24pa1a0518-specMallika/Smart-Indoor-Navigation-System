// --- 1. Graph Definitions for VIT Campus ---
const VIT_CENTER = [16.5665, 81.5225];

const nodes = {
    main_gate: { id: "main_gate", name: "Main Gate", lat: 16.5670, lng: 81.5215 },
    admin: { id: "admin", name: "Admin Block", lat: 16.5665, lng: 81.5225 },
    library: { id: "library", name: "Library", lat: 16.5668, lng: 81.5230 },
    cse: { id: "cse", name: "CSE Department", lat: 16.5675, lng: 81.5235 },
    ece: { id: "ece", name: "ECE Department", lat: 16.5660, lng: 81.5235 },
    canteen: { id: "canteen", name: "Canteen", lat: 16.5655, lng: 81.5228 },
    // Intermediate routing points ensuring smooth paths along roads
    p1: { id: "p1", name: "Junction 1", lat: 16.5667, lng: 81.5220 },
    p2: { id: "p2", name: "Junction 2", lat: 16.5666, lng: 81.5228 },
    p3: { id: "p3", name: "Junction 3", lat: 16.5670, lng: 81.5232 },
    p4: { id: "p4", name: "Junction 4", lat: 16.5662, lng: 81.5232 }
};

const edges = [
    ['main_gate', 'p1'],
    ['p1', 'admin'],
    ['p1', 'p2'],
    ['admin', 'p2'],
    ['p2', 'library'],
    ['library', 'p3'],
    ['p2', 'p4'],
    ['p3', 'cse'],
    ['p4', 'ece'],
    ['p4', 'canteen'],
    ['admin', 'p4']
];

// --- 2. Math & Utilities ---

// Calculate distance in meters between two lat/lng coordinates using Haversine formula
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371e3; // metres
    const φ1 = lat1 * Math.PI/180;
    const φ2 = lat2 * Math.PI/180;
    const Δφ = (lat2-lat1) * Math.PI/180;
    const Δλ = (lon2-lon1) * Math.PI/180;

    const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ/2) * Math.sin(Δλ/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

    return R * c;
}

// Build adjacency matrix with distances as weights
const graph = {};
Object.keys(nodes).forEach(n => graph[n] = {});

edges.forEach(([n1, n2]) => {
    const dist = calculateDistance(nodes[n1].lat, nodes[n1].lng, nodes[n2].lat, nodes[n2].lng);
    graph[n1][n2] = dist;
    graph[n2][n1] = dist; // undirected graph
});

// Calculate bearing strictly from coordinate 1 to coordinate 2
function calculateBearing(lat1, lon1, lat2, lon2) {
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const λ1 = lon1 * Math.PI / 180;
    const λ2 = lon2 * Math.PI / 180;

    const y = Math.sin(λ2 - λ1) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) -
              Math.sin(φ1) * Math.cos(φ2) * Math.cos(λ2 - λ1);
    const θ = Math.atan2(y, x);
    return (θ * 180 / Math.PI + 360) % 360; // in degrees
}

// Determine turn instruction based on change in bearing
function getTurnInstruction(bearing1, bearing2) {
    let diff = bearing2 - bearing1;
    if (diff < -180) diff += 360;
    if (diff > 180) diff -= 360;
    
    // diff is now between -180 and 180
    if (Math.abs(diff) < 30) return { action: 'straight', text: 'Go Straight' };
    if (diff >= 30 && diff <= 150) return { action: 'right', text: 'Turn Right' };
    if (diff <= -30 && diff >= -150) return { action: 'left', text: 'Turn Left' };
    if (Math.abs(diff) > 150) return { action: 'uturn', text: 'Make a U-Turn' };
    
    return { action: 'straight', text: 'Continue' };
}

// --- 3. Dijkstra's Algorithm ---
function findShortestPath(startNode, endNode) {
    const distances = {};
    const previous = {};
    const unvisited = new Set(Object.keys(nodes));
    
    Object.keys(nodes).forEach(node => {
        distances[node] = Infinity;
        previous[node] = null;
    });
    
    distances[startNode] = 0;
    
    while (unvisited.size > 0) {
        // Find min distance node
        let current = null;
        let minDist = Infinity;
        for (const node of unvisited) {
            if (distances[node] < minDist) {
                minDist = distances[node];
                current = node;
            }
        }
        
        if (current === null || current === endNode) break;
        
        unvisited.delete(current);
        
        // Explore neighbors
        for (const neighbor in graph[current]) {
            if (unvisited.has(neighbor)) {
                const alt = distances[current] + graph[current][neighbor];
                if (alt < distances[neighbor]) {
                    distances[neighbor] = alt;
                    previous[neighbor] = current;
                }
            }
        }
    }
    
    // Reconstruct path
    const path = [];
    let curr = endNode;
    while (curr) {
        path.unshift(curr);
        curr = previous[curr];
    }
    
    return path[0] === startNode ? path : [];
}

// --- 4. Leaflet Map Initialization ---
const map = L.map('map', {
    zoomControl: false // Move it or keep default based on UI, disabling here to keep custom UI clean
}).setView(VIT_CENTER, 17);

// Add OpenStreetMap tiles
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors',
    maxZoom: 19
}).addTo(map);

// Add zoom control to bottom right
L.control.zoom({ position: 'bottomright' }).addTo(map);

// Markers Dictionary
const mapMarkers = {};
let currentPolyline = null;
let simulationMarker = null;

// Plot Nodes on Map
Object.values(nodes).forEach(node => {
    // Determine if it's a main location or intermediate junction
    const isJunction = node.id.startsWith('p');
    
    const iconHtml = `<div class="${isJunction ? 'node-marker' : 'destination-marker'}" style="background-color: ${isJunction ? '#cbd5e1' : '#ef4444'}"></div>`;
    
    const icon = L.divIcon({
        html: iconHtml,
        className: 'custom-marker-icon',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
    });
    
    const marker = L.marker([node.lat, node.lng], { icon });
    marker.bindPopup(`<b>${node.name}</b>`);
    // Only display main buildings initially or keep them all minimal
    if (!isJunction) {
        marker.addTo(map);
        mapMarkers[node.id] = marker;
    }
});

// --- 5. Application State & Interaction ---
let isVoiceEnabled = true;
let simulationInterval = null;
let currentPathNodes = [];

// DOM Elements
const startSelect = document.getElementById('start-node');
const endSelect = document.getElementById('end-node');
const findPathBtn = document.getElementById('find-path-btn');
const simControls = document.getElementById('simulation-controls');
const startSimBtn = document.getElementById('start-sim-btn');
const stopSimBtn = document.getElementById('stop-sim-btn');
const navPanel = document.getElementById('nav-panel');
const currentInstruction = document.getElementById('current-instruction');
const instructionIcon = document.getElementById('instruction-icon');
const wrongWayAlert = document.getElementById('wrong-way-alert');
const toggleVoiceBtn = document.getElementById('toggle-voice-btn');
const useLocationBtn = document.getElementById('use-location-btn');

// QR / URL Param Detection for Start Node
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.has('start')) {
    const startVal = urlParams.get('start').toLowerCase();
    if (nodes[startVal] && !startVal.startsWith('p')) {
        startSelect.value = startVal;
    }
}

// Voice synthesis helper
function speak(text) {
    if (!isVoiceEnabled || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel(); // clear queue
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.1;
    window.speechSynthesis.speak(utterance);
}

// Toggle Voice
toggleVoiceBtn.addEventListener('click', () => {
    isVoiceEnabled = !isVoiceEnabled;
    toggleVoiceBtn.textContent = isVoiceEnabled ? '🔊 Voice: ON' : '🔇 Voice: OFF';
    speak(isVoiceEnabled ? "Voice guidance activated." : "Voice guidance disabled.");
});

// Use Geolocation API
useLocationBtn.addEventListener('click', () => {
    if ("geolocation" in navigator) {
        useLocationBtn.textContent = '⌛'; // loading state
        navigator.geolocation.getCurrentPosition((position) => {
            const userLat = position.coords.latitude;
            const userLng = position.coords.longitude;
            
            // Find closest main building (node without 'p' prefix)
            let closestNode = null;
            let minDistance = Infinity;
            
            Object.values(nodes).forEach(node => {
                if (!node.id.startsWith('p')) { 
                    const dist = calculateDistance(userLat, userLng, node.lat, node.lng);
                    if (dist < minDistance) {
                        minDistance = dist;
                        closestNode = node;
                    }
                }
            });
            
            if (closestNode) {
                startSelect.value = closestNode.id;
                
                // Show user's actual location on map temporarily
                const locIcon = L.divIcon({
                    html: '<div style="font-size: 24px;">📍</div>',
                    className: 'custom-marker-icon',
                    iconSize: [24, 24],
                    iconAnchor: [12, 12]
                });
                const locMarker = L.marker([userLat, userLng], {icon: locIcon}).addTo(map);
                locMarker.bindPopup("Your exact GPS location").openPopup();
                map.setView([userLat, userLng], 18);
                
                // Clean up the temporary marker after 5 seconds
                setTimeout(() => {
                    map.removeLayer(locMarker);
                }, 5000);

                speak(`Location found. You are approximately ${Math.round(minDistance)} meters from ${closestNode.name}`);
            }
            useLocationBtn.textContent = '📍';
        }, (error) => {
            console.error(error);
            alert("Unable to retrieve your location. Please ensure location services are allowed in your browser permissions.");
            useLocationBtn.textContent = '📍';
        }, { enableHighAccuracy: true });
    } else {
        alert("Geolocation is not supported by your browser");
    }
});

// Draw Path
findPathBtn.addEventListener('click', () => {
    const start = startSelect.value;
    const end = endSelect.value;
    
    if (start === end) {
        alert("Source and destination cannot be the same.");
        return;
    }
    
    // Clear previous path
    if (currentPolyline) {
        map.removeLayer(currentPolyline);
    }
    if (simulationMarker) {
        map.removeLayer(simulationMarker);
        simulationMarker = null;
    }
    
    clearInterval(simulationInterval);
    simControls.classList.remove('hidden');
    navPanel.classList.add('hidden');
    stopSimBtn.classList.add('hidden');
    startSimBtn.classList.remove('hidden');
    
    const path = findShortestPath(start, end);
    if (!path.length) {
        alert("No path found.");
        return;
    }
    
    currentPathNodes = path;
    
    // Draw polyline
    const latlngs = path.map(id => [nodes[id].lat, nodes[id].lng]);
    currentPolyline = L.polyline(latlngs, {
        color: '#3b82f6', 
        weight: 6,
        opacity: 0.8,
        className: 'animated-path' // CSS animation
    }).addTo(map);
    
    map.fitBounds(currentPolyline.getBounds(), { padding: [50, 50] });
    
    // Set initial instruction
    const totalDist = calculateTotalDistance(path);
    updateInstructionPanel("straight", `Head towards ${nodes[path[1]].name}. Total distance: ${Math.round(totalDist)}m`);
    navPanel.classList.remove('hidden');
});

function calculateTotalDistance(path) {
    let dist = 0;
    for(let i=0; i < path.length-1; i++) {
        dist += graph[path[i]][path[i+1]];
    }
    return dist;
}

// --- 6. Simulation & Turn-by-Turn Logic ---

function getIconForAction(action) {
    switch(action) {
        case 'left': return '⬅️';
        case 'right': return '➡️';
        case 'uturn': return '⬇️';
        case 'arrive': return '🏁';
        case 'straight':
        default: return '⬆️';
    }
}

function updateInstructionPanel(action, text) {
    instructionIcon.textContent = getIconForAction(action);
    currentInstruction.textContent = text;
}

startSimBtn.addEventListener('click', () => {
    if (!currentPathNodes.length) return;
    
    startSimBtn.classList.add('hidden');
    stopSimBtn.classList.remove('hidden');
    
    // Add simulation marker
    const startNode = nodes[currentPathNodes[0]];
    const simIcon = L.divIcon({
        html: '<div class="user-marker"></div>',
        className: 'custom-marker-icon',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
    });
    
    if (simulationMarker) map.removeLayer(simulationMarker);
    simulationMarker = L.marker([startNode.lat, startNode.lng], { icon: simIcon, zIndexOffset: 1000 }).addTo(map);
    map.setView([startNode.lat, startNode.lng], 18); // Zoom in on start
    
    speak(`Starting navigation to ${nodes[currentPathNodes[currentPathNodes.length-1]].name}. Head straight.`);
    
    startSimulationLoop();
});

stopSimBtn.addEventListener('click', stopSimulation);

function stopSimulation() {
    clearInterval(simulationInterval);
    stopSimBtn.classList.add('hidden');
    startSimBtn.classList.remove('hidden');
    if (simulationMarker) {
        map.removeLayer(simulationMarker);
        simulationMarker = null;
    }
    wrongWayAlert.classList.add('hidden');
    updateInstructionPanel("straight", "Simulation Stopped.");
}

function startSimulationLoop() {
    let currentSegmentIndex = 0;
    let progress = 0; // 0.0 to 1.0 along current segment
    const stepSizeMeters = 2; // meters per simulation tick
    
    // State for instruction triggers
    let nextNodeInstructionGiven = false;
    
    simulationInterval = setInterval(() => {
        if (currentSegmentIndex >= currentPathNodes.length - 1) {
            // Arrived
            clearInterval(simulationInterval);
            updateInstructionPanel('arrive', "You have arrived at your destination!");
            speak("You have arrived at your destination.");
            stopSimBtn.classList.add('hidden');
            startSimBtn.classList.remove('hidden');
            return;
        }
        
        const nodeA = nodes[currentPathNodes[currentSegmentIndex]];
        const nodeB = nodes[currentPathNodes[currentSegmentIndex + 1]];
        const distSeg = calculateDistance(nodeA.lat, nodeA.lng, nodeB.lat, nodeB.lng);
        
        // Advance progress
        const progressIncrement = stepSizeMeters / distSeg;
        progress += progressIncrement;
        
        if (progress >= 1.0) {
            // Move to next segment
            currentSegmentIndex++;
            progress = 0;
            nextNodeInstructionGiven = false;
            return;
        }
        
        // Calculate current exact position
        const curLat = nodeA.lat + (nodeB.lat - nodeA.lat) * progress;
        const curLng = nodeA.lng + (nodeB.lng - nodeA.lng) * progress;
        
        simulationMarker.setLatLng([curLat, curLng]);
        map.panTo([curLat, curLng]);
        
        // Distance remaining to nodeB
        const distRemaining = (1 - progress) * distSeg;
        
        // Turn-by-turn Logic: Provide instruction ~15 meters before intersection
        if (distRemaining <= 15 && !nextNodeInstructionGiven && currentSegmentIndex < currentPathNodes.length - 2) {
            const nodeC = nodes[currentPathNodes[currentSegmentIndex + 2]];
            
            const bearing1 = calculateBearing(nodeA.lat, nodeA.lng, nodeB.lat, nodeB.lng);
            const bearing2 = calculateBearing(nodeB.lat, nodeB.lng, nodeC.lat, nodeC.lng);
            
            const turn = getTurnInstruction(bearing1, bearing2);
            
            const nextNodeName = (nodeB.name.startsWith("Junction")) ? "the turn" : nodeB.name;
               
            if (turn.action !== 'straight') {
                const text = `In ${Math.round(distRemaining)}m, ${turn.text.toLowerCase()} at ${nextNodeName}`;
                updateInstructionPanel(turn.action, text);
                speak(text);
            } else {
                const text = `Continue straight past ${nextNodeName}`;
                updateInstructionPanel(turn.action, text);
            }
            
            nextNodeInstructionGiven = true;
            
        } else if (!nextNodeInstructionGiven) {
            // Normal segment info
            const segmentTarget = (nodeB.name.startsWith("Junction")) ? "next checkpoint" : nodeB.name;
            updateInstructionPanel("straight", `Head straight. ${Math.round(distRemaining)}m to ${segmentTarget}`);
        }
        
    }, 500); // Check every 0.5s for realistic simulation speeds
}

// --- 7. Wrong Direction Detection Mock (For showcase) ---
// Since we don't have real device GPS in this environment, we can expose a 
// manual trigger or mock it in simulation to demonstrate the logic requested.
window.triggerWrongWay = () => {
    wrongWayAlert.classList.remove('hidden');
    speak("Warning! You are going the wrong way. Please turn back.");
    // Auto hide after 5 seconds to simulate correcting path
    setTimeout(() => {
        wrongWayAlert.classList.add('hidden');
    }, 5000);
}


// --- 8. Authentication Logic ---

const auth = {
    currentUser: JSON.parse(localStorage.getItem('vit_nav_user')) || null,
    
    signup(name, email, password) {
        const users = JSON.parse(localStorage.getItem('vit_nav_users')) || [];
        if (users.find(u => u.email === email)) {
            throw new Error("User already exists.");
        }
        const newUser = { name, email, password };
        users.push(newUser);
        localStorage.setItem('vit_nav_users', JSON.stringify(users));
        this.login(email, password);
    },
    
    login(email, password) {
        const users = JSON.parse(localStorage.getItem('vit_nav_users')) || [];
        const user = users.find(u => u.email === email && u.password === password);
        if (!user) {
            throw new Error("Invalid email or password.");
        }
        this.currentUser = user;
        localStorage.setItem('vit_nav_user', JSON.stringify(user));
        updateUIForAuth();
    },
    
    logout() {
        this.currentUser = null;
        localStorage.removeItem('vit_nav_user');
        location.reload(); // Simplest way to reset state
    }
};

// DOM for Auth
const authOverlay = document.getElementById('auth-overlay');
const loginForm = document.getElementById('login-form');
const signupForm = document.getElementById('signup-form');
const tabLogin = document.getElementById('tab-login');
const tabSignup = document.getElementById('tab-signup');
const authError = document.getElementById('auth-error');
const userProfile = document.getElementById('user-profile');
const userDisplayName = document.getElementById('user-display-name');
const logoutBtn = document.getElementById('logout-btn');

function updateUIForAuth() {
    if (auth.currentUser) {
        authOverlay.classList.add('hidden');
        userProfile.classList.remove('hidden');
        userDisplayName.textContent = auth.currentUser.name;
        speak(`Welcome back, ${auth.currentUser.name}`);
    } else {
        authOverlay.classList.remove('hidden');
        userProfile.classList.add('hidden');
    }
}

// Switch Tabs
tabLogin.addEventListener('click', () => {
    tabLogin.classList.add('active');
    tabSignup.classList.remove('active');
    loginForm.classList.remove('hidden');
    signupForm.classList.add('hidden');
    authError.classList.add('hidden');
});

tabSignup.addEventListener('click', () => {
    tabSignup.classList.add('active');
    tabLogin.classList.remove('active');
    signupForm.classList.remove('hidden');
    loginForm.classList.add('hidden');
    authError.classList.add('hidden');
});

// Form Submissions
loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const pass = document.getElementById('login-password').value;
    try {
        auth.login(email, pass);
    } catch (err) {
        authError.textContent = err.message;
        authError.classList.remove('hidden');
    }
});

signupForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('signup-name').value;
    const email = document.getElementById('signup-email').value;
    const pass = document.getElementById('signup-password').value;
    try {
        auth.signup(name, email, pass);
    } catch (err) {
        authError.textContent = err.message;
        authError.classList.remove('hidden');
    }
});

logoutBtn.addEventListener('click', () => auth.logout());

// Initialize Auth State
updateUIForAuth();

console.log("App Initialized with Authentication. Use window.triggerWrongWay() in console to test wrong way alert.");
