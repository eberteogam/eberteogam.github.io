// Collections as the catalog template needs them: each collection with its plugins (from plugins.json)
// and the totals shown on its card. Edit collections.json and plugins.json, not this file.
module.exports=load=>{
  const plugins=load('plugins');
  return load('collections').map(c=>{
    const ps=plugins.filter(p=>p.collections.includes(c.id));
    const chat=ps.filter(p=>p.kind==='plugin');
    const n=chat.length;
    return {...c,
      plugins:ps,
      http_total:chat.reduce((a,p)=>a+p.http,0),
      conv_total:n,
      plugins_word:n===1?'plugin':'plugins',
      processes_word:n===1?'process':'processes'};
  });
};
