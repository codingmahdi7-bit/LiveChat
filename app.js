const $ = id => document.getElementById(id);
let socket = null, myId = null, currentRoom = "", typingTimer = null, typingActive = false;
const welcome = $('welcome'), chat = $('chat');
function showError(message) { $('welcomeError').textContent = message || ''; }
function cleanName(value) { return value.trim().replace(/[<>]/g, '').slice(0, 24); }
async function createRoom(name) {
  const response = await fetch('/api/create', { method: 'POST' });
  if (!response.ok) throw new Error('ساخت اتاق انجام نشد. دوباره تلاش کن.');
  const { code } = await response.json();
  connect(code, name);
}
function joinRoom(code, name) { connect(code.toUpperCase().replace(/[^A-Z0-9]/g, ''), name); }
function connect(code, name) {
  if (!/^[A-Z0-9]{6}$/.test(code)) { showError('کد اتاق باید ۶ حرف یا عدد باشد.'); return; }
  showError('در حال اتصال...');
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${scheme}//${location.host}/ws?room=${encodeURIComponent(code)}&name=${encodeURIComponent(name)}`);
  socket.addEventListener('open', () => { currentRoom = code; showError(''); welcome.classList.add('hidden'); chat.classList.remove('hidden'); $('activeCode').textContent = code; $('headerCode').textContent = code; $('headerStatus').textContent = 'متصل و آماده گفتگو'; $('messageInput').focus(); });
  socket.addEventListener('message', event => { let packet; try { packet = JSON.parse(event.data); } catch { return; } handle(packet.event, packet.data); });
  socket.addEventListener('error', () => showError('اتصال برقرار نشد. آدرس سایت یا تنظیمات سرور را بررسی کن.'));
  socket.addEventListener('close', () => { if (!chat.classList.contains('hidden')) $('headerStatus').textContent = 'اتصال قطع شد'; });
}
function handle(event, data) {
  if (event === 'joined') { myId = data.id; $('messages').innerHTML = ''; (data.messages || []).forEach(addMessage); renderMembers(data.members || []); }
  if (event === 'message') addMessage(data);
  if (event === 'presence') renderMembers(data.members || []);
  if (event === 'typing') { $('typingLine').textContent = data.active && data.id !== myId ? `${data.name} در حال نوشتن است...` : ''; }
}
function addMessage(message) {
  const box = $('messages');
  const empty = box.querySelector('.empty-state'); if (empty) empty.remove();
  if (message.type === 'system') { const line = document.createElement('div'); line.className = 'system-message'; line.textContent = message.text; box.appendChild(line); }
  else {
    const item = document.createElement('article'); item.className = `message ${message.userId === myId ? 'mine' : ''}`;
    const head = document.createElement('div'); head.className = 'message-head';
    const name = document.createElement('b'); name.textContent = message.userId === myId ? 'شما' : message.name;
    const time = document.createElement('time'); time.textContent = new Date(message.time).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
    const body = document.createElement('p'); body.textContent = message.text;
    head.append(name, time); item.append(head, body); box.appendChild(item);
  }
  box.scrollTop = box.scrollHeight;
}
function renderMembers(members) {
  $('memberCount').textContent = members.length;
  $('headerStatus').textContent = `${members.length} نفر آنلاین`;
  $('members').innerHTML = '';
  members.forEach(member => { const row = document.createElement('div'); row.className = 'member'; const avatar = document.createElement('div'); avatar.className = 'avatar'; avatar.textContent = (member.name[0] || '?').toUpperCase(); const info = document.createElement('div'); const name = document.createElement('div'); name.textContent = member.name + (member.id === myId ? ' (شما)' : ''); const status = document.createElement('small'); status.textContent = 'آنلاین'; info.append(name, status); row.append(avatar, info); $('members').appendChild(row); });
}
$('createForm').addEventListener('submit', async e => { e.preventDefault(); const name = cleanName($('createName').value); if (!name) return showError('نام نمایشی را وارد کن.'); try { await createRoom(name); } catch (error) { showError(error.message); } });
$('joinForm').addEventListener('submit', e => { e.preventDefault(); const name = cleanName($('joinName').value); if (!name) return showError('نام نمایشی را وارد کن.'); joinRoom($('roomCode').value.trim(), name); });
$('roomCode').addEventListener('input', e => e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
$('messageForm').addEventListener('submit', e => { e.preventDefault(); const text = $('messageInput').value.trim(); if (!text || !socket || socket.readyState !== WebSocket.OPEN) return; socket.send(JSON.stringify({ event: 'chat', data: { text } })); $('messageInput').value = ''; socket.send(JSON.stringify({ event: 'typing', data: { active: false } })); typingActive = false; });
$('messageInput').addEventListener('input', () => { if (!socket || socket.readyState !== WebSocket.OPEN) return; if (!typingActive) { socket.send(JSON.stringify({ event: 'typing', data: { active: true } })); typingActive = true; } clearTimeout(typingTimer); typingTimer = setTimeout(() => { socket.send(JSON.stringify({ event: 'typing', data: { active: false } })); typingActive = false; }, 1200); });
$('copyCode').addEventListener('click', async () => { try { await navigator.clipboard.writeText(currentRoom); $('copyCode').textContent = '✓'; setTimeout(() => $('copyCode').textContent = '▢', 1400); } catch { alert(`کد اتاق: ${currentRoom}`); } });
$('leaveBtn').addEventListener('click', () => { if (socket) socket.close(); socket = null; myId = null; currentRoom = ''; chat.classList.add('hidden'); welcome.classList.remove('hidden'); $('messages').innerHTML = '<div class="empty-state"><div class="empty-icon">✦</div><b>شروع یک گفت‌وگوی تازه</b><p>اولین پیام را تو بفرست!</p></div>'; });
