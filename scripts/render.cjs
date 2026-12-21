const fs=require("fs"),katex=require("katex");
let cache={};
for(const f of fs.readdirSync("chapters").filter(f=>f.endsWith(".json"))){
  const rows=JSON.parse(fs.readFileSync("chapters/"+f));
  for(const row of rows)for(const group of row.math||[])for(const m of group)if(typeof m==="object"){
    const t=m.display||m.tex;const key=(m.display?"D":"I")+t;
    if(!(key in cache))cache[key]=katex.renderToString(t,{displayMode:!!m.display,throwOnError:true,strict:"ignore",output:"mathml",trust:false});
  }
}
fs.writeFileSync("assets/formulas.json",JSON.stringify(cache));
console.log(Object.keys(cache).length+" distinct formula layouts");
