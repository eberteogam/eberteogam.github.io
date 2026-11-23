// Builds the SailPoint license views from shared partials.
//
//   node services/sailpoint/_src/build.js
//
// _src/views/<name>.html  -> services/sailpoint/<name>/index.html
// A view lists the partials it uses with <!-- @include file.html --> and sets its values with
// <!-- @vars {...} -->. Partials can include other partials and use {{name}} placeholders.
// Elements marked data-only="iiq" or data-only="isc" are kept only in that license's view,
// so each generated page holds only its own content. Edit the partials, never the generated pages.
const fs=require('fs'),path=require('path');
const SRC=__dirname,PARTIALS=path.join(SRC,'partials'),VIEWS=path.join(SRC,'views'),OUT=path.resolve(SRC,'..');

const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');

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

const views=fs.readdirSync(VIEWS).filter(f=>f.endsWith('.html'));
for(const file of views){
  const name=path.basename(file,'.html');
  let html=read(path.join(VIEWS,file));
  const vm=html.match(/<!-- @vars ([\s\S]*?) -->\n?/);
  const vars=vm?JSON.parse(vm[1]):{};html=html.replace(vm?vm[0]:'','');
  if(!vars.license)throw new Error(file+': @vars needs "license"');
  html=keepLicense(expand(html),vars.license);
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
