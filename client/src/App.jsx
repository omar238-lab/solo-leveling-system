import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';

const API = import.meta.env.VITE_API || 'http://localhost:4000';

function useAutoSave(player, username){
  const timeout = useRef(null);
  useEffect(()=>{
    if(!username || !player) return;
    if(timeout.current) clearTimeout(timeout.current);
    timeout.current = setTimeout(async ()=>{
      try{ await axios.post(`${API}/api/player/${username}/save`, player); }catch(e){console.error(e);}
    }, 600);
    return ()=> clearTimeout(timeout.current);
  }, [player, username]);
}

export default function App(){
  const [username, setUsername] = useState(localStorage.getItem('username')||'');
  const [player, setPlayer] = useState(null);
  const socketRef = useRef();

  useEffect(()=>{
    socketRef.current = io(API);
    socketRef.current.on('connect', ()=> console.log('socket connected'));
    socketRef.current.on('player_saved', (d)=> console.log('saved', d));
    return ()=> socketRef.current.disconnect();
  },[]);

  useAutoSave(player, username);

  const login = async ()=>{
    if(!username) return alert('enter username');
    try{
      const res = await axios.post(`${API}/api/player`, { username, name: username });
      setPlayer(res.data);
      localStorage.setItem('username', username);
      socketRef.current.emit('join', { username });
    }catch(e){ console.error(e); alert('Cannot create player'); }
  };

  const completeQuest = async (questId)=>{
    try{
      const res = await axios.post(`${API}/api/player/${username}/completeQuest`, { questId });
      setPlayer(res.data.player);
    }catch(e){ console.error(e); }
  };

  if(!player) return (
    <div className="center">
      <h1>Solo Leveling System</h1>
      <input value={username} onChange={e=>setUsername(e.target.value)} placeholder="username" />
      <button onClick={login}>Start</button>
    </div>
  );

  return (
    <div className="app">
      <header className="header"><h1>Solo Leveling System</h1><div>Welcome {player.name}</div></header>
      <div className="panel">
        <div>HP: {player.hp} | Chronicles: {player.chronicles} | XP: {player.xp}</div>
        <h3>Daily Quests</h3>
        <ul>
          {player.quests.map(q=>(
            <li key={q.id}>{q.desc} (+{q.xp}) - {q.status} {q.status!=='completed' && <button onClick={()=>completeQuest(q.id)}>Complete</button>}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
