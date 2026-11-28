// Builds the SailPoint license views from shared partials.
//
//   node services/sailpoint/_src/build.js
//
// _src/views/<name>.html  -> services/sailpoint/<name>/index.html
// A view lists the partials it uses with <!-- @include file.html --> and sets its values with
// <!-- @vars {...} -->. Partials can include other partials and use {{name}} placeholders.
// Elements marked data-only="iiq" or data-only="isc" are kept only in that license's view,
// so each generated page holds only its own content. Edit the partials, never the generated pages.
//
// Repeated content comes from data: _src/data/<name>.json is a list of items (or <name>.js, a module
// that builds the list from other data files), and
//   <!-- @each name -->  ...markup using {{field}}...  <!-- @end name -->
// repeats the markup once per item. An item with "for": ["iiq"] appears only in that license's view;
// an item without "for" appears in every view. Loops can nest over an item's own list and filter:
//   <!-- @each plugins in plugins where kind=plugin --> ... <!-- @end plugins -->
// Placeholders a loop doesn't know are left for the view's @vars.
const fs=require('fs'),path=require('path');
const SRC=__dirname,PARTIALS=path.join(SRC,'partials'),VIEWS=path.join(SRC,'views'),DATA=path.join(SRC,'data'),OUT=path.resolve(SRC,'..');

const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const escHtml=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

const loadJson=name=>JSON.parse(read(path.join(DATA,name+'.json')));
function loadData(name){
  const js=path.join(DATA,name+'.js');
  return fs.existsSync(js)?require(js)(loadJson):loadJson(name);   // a .js module reads the raw .json files
}

function eachBlocks(html,license,parent){
  return html.replace(/^[ \t]*<!-- @each ([\w-]+)(?: in (\w+))?(?: where (\w+)=([\w-]+))? -->\n([\s\S]*?)^[ \t]*<!-- @end \1 -->\n?/gm,(m,name,field,key,val,tpl)=>{
    let items=field?(parent&&parent[field]):loadData(name);
    if(!Array.isArray(items))throw new Error(`@each ${name}: no list${field?' in "'+field+'"':''}`);
    items=items.filter(it=>(!it.for||it.for.includes(license))&&(!key||String(it[key])===val));
    return items.map(it=>eachBlocks(tpl,license,it).replace(/\{\{(\w+)\}\}/g,(t,k)=>
      k in it&&typeof it[k]!=='object'?escHtml(it[k]):t)).join('');
  });
}

function expand(text,seen=[]){
  return text.replace(/^[ \t]*<!-- @include ([\w.-]+) -->\n?/gm,(m,name)=>{
    if(seen.includes(name))throw new Error('include loop: '+[...seen,name].join(' > '));
    return expand(read(path.join(PARTIALS,name)),[...seen,name]);
  });
}

// Remove every element whose data-only names another license (with its whole subtree).
function keepLicense(html,license){
  const open=/<([a-z][a-z0-9]*)\b[^>]*?\sdata-only="(\w+)"[^>]*>/g;
  let m;
  while((m=open.exec(html))){
    const [tag,name,only]=[m[0],m[1],m[2]];
    if(only===license){
      const clean=tag.replace(/\sdata-only="\w+"/,'');
      html=html.slice(0,m.index)+clean+html.slice(m.index+tag.length);
      open.lastIndex=m.index+clean.length;continue;
    }
    // find the matching close tag, counting nested elements of the same name
    const re=new RegExp(`<${name}\\b[^>]*>|</${name}>`,'g');re.lastIndex=m.index+tag.length;
    let depth=1,end=-1,t;
    while(depth&&(t=re.exec(html))){depth+=t[0][1]==='/'?-1:1;if(!depth)end=t.index+t[0].length;}
    if(end<0)throw new Error('no closing </'+name+'> for: '+tag.slice(0,80));
    // take the element's own line(s) with it
    let a=m.index,b=end;
    const ls=html.lastIndexOf('\n',a-1)+1;if(/^[ \t]*$/.test(html.slice(ls,a)))a=ls;
    if(html[b]==='\n'&&a===ls)b++;
    html=html.slice(0,a)+html.slice(b);open.lastIndex=a;
  }
  return html;
}

function buildAll(){
const views=fs.readdirSync(VIEWS).filter(f=>f.endsWith('.html'));
for(const k of Object.keys(require.cache))if(k.startsWith(DATA))delete require.cache[k];   // re-read data modules
for(const file of views){
  const name=path.basename(file,'.html');
  let html=read(path.join(VIEWS,file));
  const vm=html.match(/<!-- @vars ([\s\S]*?) -->\n?/);
  const vars=vm?JSON.parse(vm[1]):{};html=html.replace(vm?vm[0]:'','');
  if(!vars.license)throw new Error(file+': @vars needs "license"');
  html=keepLicense(eachBlocks(expand(html),vars.license),vars.license);
  vars.n_plugins=(html.match(/<li class="kit-row"/g)||[]).length;
  vars.n_collections=(html.match(/<article class="kit-ccard"/g)||[]).length;
  html=html.replace(/\{\{(\w+)\}\}/g,(m,k)=>{if(!(k in vars))throw new Error(file+': no value for {{'+k+'}}');return vars[k];});
  if(/data-only=/.test(html))throw new Error(file+': unresolved data-only left');
  html=html.replace('<!DOCTYPE html>\n',`<!DOCTYPE html>\n<!-- Generated from services/sailpoint/_src/views/${file} by _src/build.js. Edit the partials and rebuild; changes here are overwritten. -->\n`);
  const dst=path.join(OUT,name,'index.html');
  fs.mkdirSync(path.dirname(dst),{recursive:true});
  fs.writeFileSync(dst,html.replace(/\n/g,'\r\n'));
  console.log(`${path.relative(OUT,dst)}  (${vars.n_plugins} plugins, ${vars.n_collections} collections)`);
}
}

buildAll();

// node _src/build.js --watch : rebuild every time a file under _src is saved (Ctrl+C to stop).
if(process.argv.includes('--watch')){
  let timer=null;
  console.log('Watching '+SRC+' for changes...');
  fs.watch(SRC,{recursive:true},(ev,file)=>{
    if(!file||file.endsWith('build.js'))return;
    clearTimeout(timer);
    timer=setTimeout(()=>{
      console.log(`\n${new Date().toLocaleTimeString()}  ${file} changed, rebuilding`);
      try{buildAll();}catch(e){console.error('Build failed: '+e.message);}
    },150);
  });
}
