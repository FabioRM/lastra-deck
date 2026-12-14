'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {manifests,checkRelease,checkPublisher,checkUpdater}=require('../scripts/windows-release');

test('only matching NSIS bytes can supply a WinGet digest and the single published release URL',()=>{
  const bytes=Buffer.from('fixture');
  const sha512=createHash('sha512').update(bytes).digest('base64');
  const file='Lastra-Setup-2.10.0.exe';
  const meta={version:'2.10.0',path:file,sha512,files:[{url:file,size:bytes.length,sha512}]};
  const digest=checkRelease(meta,bytes,'2.10.0');
  assert.equal(digest,createHash('sha256').update(bytes).digest('hex').toUpperCase());
  for(const changed of [{version:'1'},{path:'other.exe'},{sha512:''},{files:[]},
    {files:[{...meta.files[0],url:'https://example.com/other.exe'}]},
    {files:[{...meta.files[0],size:99}]},{files:[{...meta.files[0],sha512:'wrong'}]}]) {
    assert.throws(()=>checkRelease({...meta,...changed},bytes,'2.10.0'));
  }
  assert.throws(()=>checkRelease(meta,Buffer.from('edited!'),'2.10.0'));
  const all=manifests('2.10.0',digest);
  assert.equal(Object.keys(all).length,3);
  assert.deepEqual(all['FabioRM.Lastra.installer.yaml'].Installers,[{Architecture:'x64',
    InstallerUrl:'https://github.com/FabioRM/lastra-deck/releases/download/v2.10.0/'+file,InstallerSha256:digest}]);
  assert.throws(()=>manifests('..',digest));
  assert.throws(()=>manifests('2.10.0',''));
});

test('signed gate exercises both acceptance and rejection in the updater verifier',async()=>{
  const probe=async(names,file)=>{
    assert.equal(file,'setup.exe');
    return names.length===1 && names[0]==='Fixture' ? null : 'wrong certificate';
  };
  await checkUpdater('setup.exe','Fixture',probe);
  for(const answer of [null,undefined,'','always rejected']) {
    await assert.rejects(checkUpdater('setup.exe','Fixture',async()=>answer),/Updater did not/);
  }
  await assert.rejects(checkUpdater('setup.exe','Fixture',async()=>{throw Error('offline');}),/offline/);
  await assert.rejects(checkUpdater('setup.exe','',probe),/publisher/);
});

test('release gate binds the update feed to the signed application and installer',()=>{
  const who={publisher:'Fixture',thumbprint:'abc'};
  const feed={publisherName:['Fixture'],provider:'github',owner:'FabioRM',repo:'lastra-deck'};
  checkPublisher(feed,who,who);
  checkPublisher({...feed,publisherName:who.publisher},who,who);
  for(const changed of [{repo:'lastra'},{provider:'custom'},{owner:'other'},
    {publisherName:['Fixture','other']},{publisherName:null},{publisherName:undefined}]) {
    assert.throws(()=>checkPublisher({...feed,...changed},who,who));
  }
  assert.throws(()=>checkPublisher(feed,who,{...who,thumbprint:'def'}));
  assert.throws(()=>checkPublisher(feed,who,{...who,publisher:'Other'}));
});
