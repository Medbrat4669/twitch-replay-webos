async function gql(body){
 const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),16000)
 try{
 const r=await fetch('https://gql.twitch.tv/gql',{method:'POST',headers:{'Client-ID':'kimne78kx3ncx6brgo4mv6wki5h1ko'},body:JSON.stringify(body),signal:ctl.signal})
 if(!r.ok)throw Error('Twitch HTTP '+r.status)
 const x=await r.json()
 if(!x.data) throw Error(x.errors?x.errors[0].message:'Ошибка Twitch')
 return x.data
 }finally{clearTimeout(timer)}
}
const playbackQuery='query($id:ID!){video(id:$id){title lengthSeconds owner{login}} videoPlaybackAccessToken(id:$id,params:{platform:"web",playerBackend:"mediaplayer",playerType:"site"}){signature value}}'
async function comments(id,position){
 const variables={videoID:id,contentOffsetSeconds:position}
 const data=await gql({operationName:'VideoCommentsByOffsetOrCursor',variables,extensions:{persistedQuery:{version:1,sha256Hash:'b70a3591ff0f4e0313d126c6a1502d79a1c02baebb288227c582044aa76adf6a'}}})
 return data.video&&data.video.comments
}
