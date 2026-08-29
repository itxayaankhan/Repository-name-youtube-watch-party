# WatchTogether — YouTube Watch Party

Full-stack project using **React + Node.js + Express + MongoDB + Socket.IO**. No TypeScript.

## Folders
- `BackEnd` — Express API, MongoDB, Socket.IO server
- `FrontEnd` — React + Vite UI

## Backend
```bash
cd BackEnd
npm install
```
Create `BackEnd/.env`:
```env
PORT=5000
MONGODB_URI=mongodb+srv://YOUR_USERNAME:YOUR_PASSWORD@YOUR_CLUSTER.mongodb.net/youtube-watch-party?retryWrites=true&w=majority
CLIENT_URL=http://localhost:5173
```
Then:
```bash
npm run dev
```

## Frontend
In a second terminal:
```bash
cd FrontEnd
npm install
```
Create `FrontEnd/.env`:
```env
VITE_API_URL=http://localhost:5000
VITE_SOCKET_URL=http://localhost:5000
```
Then:
```bash
npm run dev
```
Open `http://localhost:5173`.

## Test
1. Create a room with a username.
2. Copy the room invite link/code.
3. Open another browser/incognito window.
4. Join with another username.
5. Host/Moderator can play, pause, seek and change video.
6. Host can promote a participant to Moderator or remove them.
7. Everyone can chat.

## MongoDB
The database name is `youtube-watch-party`. The app creates a unique `roomId` index and stores room state/participants.

## Assignment features
- Room create/join
- Unique room codes
- YouTube IFrame API
- Socket.IO real-time sync
- Play/pause/seek/change-video synchronization
- Host / Moderator / Participant roles
- Backend permission checks
- Host role assignment and participant removal
- Participant list
- Basic chat
