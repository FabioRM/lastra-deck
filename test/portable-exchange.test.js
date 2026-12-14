'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {prepareExchange} = require('../src/main/profile-exchange');
const {DEFAULT_APPEARANCE} = require('../src/shared/appearance');
const {PortableReview,themeFrom,portablePayload,seal,unseal} = require('../src/main/portable-exchange');
const {tempDir} = require('./helpers/temp-dir');

const pass='test phrase for this file';
const sound = {id:'chime',type:'sound',command:'play',file:'C:\\private\\chime.wav'};
const profile = {keys:[{id:'one',action:sound},{id:'two',action:{type:'sequence',steps:[sound]}}]};
const wav=Buffer.concat([Buffer.from('RIFF'),Buffer.from([36,0,0,0]),Buffer.from('WAVEfmt '),Buffer.alloc(28)]);

test('portable profile and page exchanges require picked clips, deduplicate nested sound actions and write only after approval',async t=>{
  const dir=tempDir(t);
  const clip=path.join(dir,'chime.wav');
  const file=path.join(dir,'file.lastrashare');
  const folder=path.join(dir,'storage');
  const review=new PortableReview(folder);
  await fs.writeFile(clip,wav);
  for (const kind of ['page','profile']) {
    const {bundle}=prepareExchange(kind,profile,'home');
    await assert.rejects(portablePayload(bundle),/Select one/);
    const payload=await portablePayload(bundle,[clip]);
    assert.equal(Object.keys(payload.audio).length,1);
    assert.ok(!JSON.stringify(payload).includes('private'));
    assert.ok(JSON.stringify(bundle).includes('private'));
    await fs.writeFile(file,await seal(payload));
    if (process.platform!=='win32') continue;
    const pending=await review.open(file);
    assert.equal(pending.clips,1);
    assert.equal(pending.bundle.kind,kind);
    if (kind==='page') await assert.rejects(fs.stat(folder),{code:'ENOENT'});
    await assert.rejects(review.accept('not-the-ticket'));
    await review.accept(pending.ticket);
    const files=await fs.readdir(folder);
    assert.equal(files.length,1);
    assert.deepEqual(await fs.readFile(path.join(folder,files[0])),wav);
    await assert.rejects(review.accept(pending.ticket));
  }
});

test('wrong passphrases, changed ciphertext, short phrases and damaged unencrypted audio fail closed',async t=>{
  const dir=tempDir(t);
  const clip=path.join(dir,'chime.wav');
  const file=path.join(dir,'file.lastrashare');
  const review=new PortableReview(path.join(dir,'storage'));
  const {bundle}=prepareExchange('profile',profile);
  await fs.writeFile(clip,Buffer.alloc(100));
  await assert.rejects(portablePayload(bundle,[clip]),/audio clips/);
  await fs.writeFile(clip,wav);
  const payload=await portablePayload(bundle,[clip]);
  await assert.rejects(seal(payload,'short'),/passphrase/);
  const encrypted=await seal(payload,pass);
  assert.ok(!encrypted.includes('chime') && !encrypted.includes(pass));
  const parsed=JSON.parse(encrypted);
  const changed=Buffer.from(parsed.data,'base64');
  changed[0]^=1;
  await assert.rejects(unseal({...parsed,data:changed.toString('base64')},pass),/damaged/);
  await fs.writeFile(file,encrypted);
  const locked=await review.open(file);
  assert.equal(locked.locked,true);
  await assert.rejects(review.unlock(locked.ticket,'wrong passphrase'),/damaged/);
  assert.deepEqual(await unseal(parsed,pass),payload);
  review.clear();
  await assert.rejects(review.unlock(locked.ticket,pass));
  payload.audio[Object.keys(payload.audio)[0]]=Buffer.concat([wav,wav]).toString('base64');
  await fs.writeFile(file,await seal(payload));
  await assert.rejects(review.open(file),/Invalid portable/);
  await assert.rejects(fs.stat(path.join(dir,'storage')),{code:'ENOENT'});
});

test('shared themes can change only appearance and require a matching pending review',async t=>{
  const dir=tempDir(t);
  const file=path.join(dir,'theme.lastrashare');
  const review=new PortableReview(dir);
  const theme=themeFrom({...DEFAULT_APPEARANCE,powerSaver:true,gamePowerApps:'Example.exe'});
  assert.equal(theme.powerSaver,undefined);
  assert.equal(theme.gamePowerApps,undefined);
  assert.throws(()=>themeFrom({...theme,accent:'file:secret'}));
  await fs.writeFile(file,await seal({theme},pass));
  const {ticket}=await review.open(file);
  assert.deepEqual((await review.unlock(ticket,pass)).theme,theme);
  assert.deepEqual(await review.accept(ticket),theme);
  await assert.rejects(review.accept(ticket));
});
