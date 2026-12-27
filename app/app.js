const $=q=>document.querySelector(q), v=$('video'), box=$('input'), list=$('#list'), msg=$('#msg'), statusBox=$('#status'), lines=$('#lines')
let active='', serial=0, hls, duration=0, lastFocus, timer, epoch=0, next, queue=[], busy=false, retry=0, seen=new Set(), last=-1, target=null, seekTimer
function clock(t){return [Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].map(n=>('0'+n).slice(-2)).join(':')}
function resumeButton(){
 const id=localStorage.last, btn=$('#resume')
 btn.hidden=!id
 if(id)btn.textContent='Продолжить · '+clock(+localStorage[id]||0)
 btn.onclick=()=>play(id)
}
async function search(){
 const term=box.value.trim().replace(/^https?:\/\/(www\.|m\.)?twitch\.tv\//i,'').split(/[?#]/)[0].replace(/\/$/,'')
 const id=term.match(/^(?:videos\/)?(\d+)$/)
 if(id)return play(id[1])
 if(!/^\w{1,25}$/.test(term)){msg.textContent='Проверьте ник или номер записи';return}
 const s=++serial
 list.textContent='';msg.textContent='Ищем записи…'
 try{
 const {user}=await gql({query:'query($login:String!){user(login:$login){videos(first:25,type:ARCHIVE){edges{node{id title createdAt lengthSeconds previewThumbnailURL(width:320,height:180)}}}}}',variables:{login:term.toLowerCase()}})
 if(s!==serial)return
 const items=user?user.videos.edges:[]
 localStorage.channel=term
 msg.textContent=items.length?'Записи · '+term:'Записей нет или канал не найден'
 for(const {node:n} of items){
 const b=document.createElement('button')
 b.innerHTML='<img><span></span>'
 b.firstChild.src=n.previewThumbnailURL
 b.lastChild.textContent=n.title
 const detail=document.createElement('small')
 detail.textContent=new Date(n.createdAt).toLocaleDateString('ru-RU')+'   ·   '+clock(n.lengthSeconds)+(Number(localStorage[n.id])?'   ·   Просмотрено '+clock(+localStorage[n.id]):'')
 b.lastChild.appendChild(detail);b.onclick=()=>play(n.id);list.appendChild(b)
 }
 if(list.firstChild)list.firstChild.focus()
 }catch(e){if(serial===s)msg.textContent=e.message}
}
function save(){
 if(active&&v.currentTime>0&&duration){
 localStorage.last=active;localStorage[active]=duration-v.currentTime<10?0:Math.floor(v.currentTime)
 }
}
function closeVideo(){
 save();serial++;epoch++;active='';clearTimeout(seekTimer);target=null
 if(hls)hls.destroy()
 hls=null;v.pause();v.removeAttribute('src');v.load()
 $('section').hidden=true;$('main').hidden=false;resumeButton()
 if(lastFocus)lastFocus.focus()
}
async function play(id){
 const s=++serial
 lastFocus=document.activeElement;lastFocus.blur();active=id;duration=0
 $('main').hidden=true;$('section').hidden=false;statusBox.textContent='Загружаем запись…'
 $('#title').textContent='';$('footer').hidden=true;lines.textContent='';last=-1;next=null
 try{
 const {video,videoPlaybackAccessToken:a}=await gql({query:playbackQuery,variables:{id}})
 if(s!==serial)return
 if(!video||!a)throw Error('Запись недоступна')
 duration=video.lengthSeconds
 $('#title').textContent=video.owner.login+'   /   '+video.title
 const start=+localStorage[id]||0
 resetChat(start)
 const url='https://usher.ttvnw.net/vod/'+id+'.m3u8?allow_source=true&allow_audio_only=false&player=twitchweb&playlist_include_framerate=true&nauthsig='+encodeURIComponent(a.signature)+'&nauth='+encodeURIComponent(a.value)
 hls=new Hls({startPosition:start,maxBufferLength:18,maxMaxBufferLength:35,enableWorker:false})
 hls.on(Hls.Events.ERROR,(_,d)=>{
 if(s===serial&&d.fatal)statusBox.textContent='Видео недоступно · '+d.details+' '+(d.response?d.response.code:'')
 })
 hls.on(Hls.Events.MANIFEST_PARSED,()=>{if(s===serial)v.play().catch(()=>{if(s===serial)statusBox.textContent='Нажмите OK для запуска'})})
 hls.loadSource(url);hls.attachMedia(v)
 }catch(e){if(s===serial)statusBox.textContent=e.message}
}
function resetChat(t){
 epoch++;next=Math.max(0,Math.floor(t)-18);queue=[];seen.clear();busy=false;retry=0;last=t;lines.textContent='Загрузка чата…';pump(t)
}
async function pump(t){
 if(busy||next===null||Date.now()<retry||queue.length>350||queue.length&&queue[queue.length-1].contentOffsetSeconds>t+25)return
 const e=epoch, pos=next;busy=true
 try{
 const page=await comments(active,pos)
 if(e!==epoch)return
 const edges=page?page.edges:[]
 if(!lines.children.length)lines.textContent=''
 for(const {node:n} of edges)if(!seen.has(n.id)){
 seen.add(n.id);queue.push(n)
 if(seen.size>500)seen.delete(seen.values().next().value)
 }
 next=edges.length&&page.pageInfo.hasNextPage?
 Math.max(pos+1,edges[edges.length-1].node.contentOffsetSeconds):null
 if(!page){next=pos;throw Error('Чат недоступен')}
 if(!queue.length&&!lines.children.length)lines.textContent='Нет сообщений'
 }catch(err){
 if(e===epoch){retry=Date.now()+5000;if(!lines.children.length)lines.textContent='Чат недоступен · повтор через 5 с'}
 }finally{if(e===epoch)busy=false}
}
function render(n){
 const row=document.createElement('div'),name=document.createElement('b')
 name.textContent=(n.commenter?n.commenter.displayName:'Гость')+': '
 name.style.color=n.message.userColor||'#c9abff';row.appendChild(name)
 for(const f of n.message.fragments){
 if(f.emote){
 const img=new Image();img.alt=f.text;img.src='https://static-cdn.jtvnw.net/emoticons/v2/'+f.emote.emoteID+'/default/dark/1.0';row.appendChild(img)
 }else row.appendChild(document.createTextNode(f.text))
 }
 if(!lines.children.length)lines.textContent='';lines.appendChild(row);while(lines.children.length>42)lines.firstChild.remove()
}
setInterval(()=>{
 if(!active||!duration||v.readyState<1||target!==null)return
 const t=v.currentTime
 if(t<last-1||t>last+3)resetChat(t)
 last=t;pump(t)
 while(queue.length&&queue[0].contentOffsetSeconds<=t)render(queue.shift())
 if(!$('footer').hidden)progress()
},200)
function progress(){
 const t=target===null?v.currentTime:target
 $('#fill').style.width=t/duration*100+'%'
 $('#info').textContent=clock(t)+' / '+clock(duration)+'     ·     OK '+(v.paused?'играть':'пауза')+'     ·     ← → 15 с     ·     ↑ ↓ чат     ·     Назад к записям'
}
function hud(){
 clearTimeout(timer);$('footer').hidden=false;progress()
 timer=setTimeout(()=>{if(!v.paused)$('footer').hidden=true},4000)
}
v.onplaying=()=>{statusBox.textContent='';hud()}
v.onwaiting=()=>{if(active)statusBox.textContent='Загрузка…'}
v.onpause=()=>{if(active){save();hud()}}
setInterval(save,5000);window.addEventListener('pagehide',save)
function toggle(){if(v.paused)v.play().catch(()=>{});else v.pause();hud()}
v.onclick=toggle
$('#go').onclick=search
document.onkeydown=e=>{
 const k=e.keyCode
 if(active){
 e.preventDefault()
 if(k===461||k===27)return closeVideo()
 if(!duration)return
 if(k===13||k===10252||(k===415&&v.paused)||(k===19&&!v.paused))toggle()
 if(k===38||k===40)$('aside').hidden=!$('aside').hidden
 if([37,39,412,417].includes(k)){
 target=Math.min(duration-1,Math.max(0,(target===null?v.currentTime:target)+(k===37||k===412?-1:1)*(k>400||e.repeat?60:15)))
 clearTimeout(seekTimer);seekTimer=setTimeout(()=>{v.currentTime=target;resetChat(target);target=null;save()},300)
 }
 hud();return
 }
 const a=document.activeElement
 if(k===461){e.preventDefault();if(list.contains(a))box.focus();else window.close();return}
 if(k===13&&a===box){e.preventDefault();search();return}
 const buttons=[box,$('#go'),$('#resume')].filter(x=>!x.hidden),i=buttons.indexOf(a)
 let dest
 if(k===40)dest=i>=0?list.firstChild:a.nextElementSibling
 if(k===38&&i<0)dest=a.previousElementSibling||box
 if(k===39&&i>=0&&(a!==box||box.selectionStart===box.value.length))dest=buttons[i+1]
 if(k===37&&i>0)dest=buttons[i-1]
 if(dest){e.preventDefault();dest.focus()}
}
resumeButton();box.value=localStorage.channel||'';$('#go').focus()
if(box.value)search()
