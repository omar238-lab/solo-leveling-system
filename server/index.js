require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const { Server } = require('socket.io');

const app = express();
app.use(cors({ origin: process.env.FRONTEND_ORIGIN || '*' }));
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.FRONTEND_ORIGIN || '*', methods: ["GET","POST"] }
});

const MONGO = process.env.MONGO_URI || 'mongodb://localhost:27017/solo-system-web';
mongoose.connect(MONGO).then(()=>console.log('Mongo connected')).catch(e=>console.error(e));

const Schema = mongoose.Schema;
const QuestSchema = new Schema({ id:String, desc:String, xp:Number, status:String, createdAt:Date, deadline:Date }, {_id:false});
const TitleSchema = new Schema({ name:String, source:String, effect:Object, rarity:String, unlockedAt:Date }, {_id:false});
const PlayerSchema = new Schema({
  username:{type:String, required:true, index:true},
  name:String, level:{type:Number, default:1}, xp:{type:Number, default:0}, hp:{type:Number, default:100},
  chronicles:{type:Number, default:0}, titles:[TitleSchema], quests:[QuestSchema], rank:{type:String, default:'E Rank'},
  penalties:{type:Number, default:0}, lastSeenAt:Date, createdAt:{type:Date, default:Date.now}, meta:Schema.Types.Mixed
});
const Player = mongoose.model('Player', PlayerSchema);

function generateInitialQuests(){
  const templates = [
    {desc:'Do 30 push-ups', xp:30},
    {desc:'Run 1 km', xp:40},
    {desc:'Read 10 pages', xp:25},
    {desc:'Practice coding 30 minutes', xp:50},
    {desc:'Meditate 15 minutes', xp:20},
  ];
  const picks = [];
  for(let i=0;i<3;i++){
    const t = templates[Math.floor(Math.random()*templates.length)];
    picks.push({ id: uuidv4(), desc: t.desc, xp: t.xp, status: 'available', createdAt: new Date(), deadline: new Date(Date.now() + 24*60*60*1000) });
  }
  return picks;
}

app.post('/api/player', async (req, res) => {
  const { username, name } = req.body;
  if(!username) return res.status(400).json({error:'username required'});
  let player = await Player.findOne({ username });
  if(!player){
    player = new Player({ username, name:name||username, quests: generateInitialQuests(), lastSeenAt: new Date() });
    await player.save();
  }
  res.json(player);
});

app.get('/api/player/:username', async (req,res)=>{
  const player = await Player.findOne({ username: req.params.username });
  if(!player) return res.status(404).json({ error:'not found' });
  res.json(player);
});

app.post('/api/player/:username/save', async (req,res)=>{
  const updates = req.body;
  const username = req.params.username;
  let player = await Player.findOne({ username });
  if(!player) return res.status(404).json({ error:'not found' });
  if(updates.name) player.name = updates.name;
  if(typeof updates.xp === 'number') player.xp = updates.xp;
  if(typeof updates.chronicles === 'number') player.chronicles = updates.chronicles;
  if(typeof updates.hp === 'number') player.hp = updates.hp;
  if(Array.isArray(updates.titles)) player.titles = updates.titles;
  if(Array.isArray(updates.quests)) player.quests = updates.quests;
  if(updates.meta) player.meta = updates.meta;
  player.lastSeenAt = new Date();
  await player.save();
  io.to(username).emit('player_saved', { username, timestamp: player.lastSeenAt });
  res.json({ ok:true, player });
});

app.post('/api/player/:username/completeQuest', async (req,res)=>{
  const { questId } = req.body;
  const username = req.params.username;
  let player = await Player.findOne({ username });
  if(!player) return res.status(404).json({ error:'not found' });
  const qIdx = player.quests.findIndex(q=>q.id===questId);
  if(qIdx === -1) return res.status(404).json({ error:'quest not found' });
  const q = player.quests[qIdx];
  const reward = 10 + Math.floor(Math.random()*21);
  player.xp += q.xp;
  player.chronicles += reward;
  player.quests.splice(qIdx,1);
  await player.save();
  io.to(username).emit('quest_completed', { questId, reward, player });
  res.json({ ok:true, reward, player });
});

io.on('connection', socket=>{
  socket.on('join', async ({ username })=>{
    socket.join(username);
    const p = await Player.findOne({ username });
    if(p) socket.emit('player', p);
  });
  socket.on('save', async ({ username, player })=>{
    const dbp = await Player.findOneAndUpdate({ username }, { $set: player }, { new:true });
    io.to(username).emit('player_saved', { player: dbp });
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, ()=> console.log('Server running on', PORT));
