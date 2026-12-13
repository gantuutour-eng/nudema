const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const database = require('./.test-db.cjs');
const origin = 'https://nudema-mongolia.com';
const jpeg = origin + '/assets/brand/nudema-share-v1.jpg';
const key = '1797157801663-6bccb95d65dd47009c62718c7e5429ed.webp';

test('static share cards work before scripts, including mobile and desktop variants', () => {
  const pages = fs.readdirSync('.').filter(f=>f.endsWith('.dc.html'));
  for (const file of [...pages,'index.html','menu.html','offline.html','admin-bulk-detail.html','whoami.html','oauth-home.html','frontend/index.html','react-ui/index.html']) {
    const head = fs.readFileSync(file,'utf8').split(/<script|<\/head>/i)[0];
    assert.ok(head.includes('property="og:image" content="'+jpeg+'"'),file);
    assert.ok(head.includes('name="twitter:image" content="'+jpeg+'"'),file);
    assert.equal(head.match(/property="og:title"/g)?.length,1,file);
  }
});

test('product links have distinct escaped public cards and safe fallback metadata',async()=>{
  const {onRequestGet}=await import('./functions/[page].js');
  const DB=database();
  DB.sqlite.exec('CREATE TABLE app_state(name TEXT PRIMARY KEY,value TEXT)');
  await DB.prepare("INSERT INTO app_state VALUES('products',?)").bind(JSON.stringify([
    {id:3,title:'Serum "A" <test> & $1',img:'/api/images/'+key},
    {id:4,title:'Secret Draft',draft:true,img:'/api/images/'+key},
    {id:5,title:'Published',images:['https://other.invalid/bad']}
  ])).run();
  const ASSETS={fetch:async()=>new Response(fs.readFileSync('Nudema Product.dc.html'),{headers:{ETag:'old'}})};
  const get=async(id,db=DB)=>{
    const request=new Request(origin+'/product?id='+id+'&token=privateToken');
    const res=await onRequestGet({request,env:{DB:db,ASSETS}});
    return (await res.text()).split('</head>')[0];
  };
  const head=await get(3);
  assert.ok(head.includes('Serum &quot;A&quot; &lt;test&gt; &amp; $1 | NUDEMA'));
  assert.ok(head.includes('property="og:url" content="'+origin+'/product?id=3"'));
  assert.deepEqual([...head.matchAll(/property="og:image" content="([^"]+)"/g)].map(m=>m[1]),[origin+'/share/'+key,jpeg]);
  for(const other of [await get(4),await get(5),await get('bad'),await get(999),await get(3,null)]){
    assert.ok(other.includes(jpeg));
    assert.doesNotMatch(other,/Secret Draft|privateToken|other.invalid|\/share\//);
  }
  DB.sqlite.close();
});

test('public share photos support GET and HEAD and redirect missing files to the JPEG',async()=>{
  const {onRequestGet,onRequestHead}=await import('./functions/share/[key].js');
  const context={request:new Request(origin+'/share/'+key),params:{key},env:{IMAGES:{get:async()=>({body:'photo',httpEtag:'etag',writeHttpMetadata:h=>h.set('Content-Type','image/webp')})}}};
  assert.equal(await (await onRequestGet(context)).text(),'photo');
  assert.equal((await onRequestHead(context)).body,null);
  context.env.IMAGES.get=async()=>null;
  assert.equal((await onRequestGet(context)).headers.get('location'),jpeg);
  context.params.key='invalid';
  assert.equal((await onRequestGet(context)).status,404);
});
