'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {writeAtomic} = require('./write-atomic');

function highlights(markdown,version) {
  const section = markdown.split(/^## /m).find(value=>value.split(/\r?\n/,1)[0].trim()===version);
  if (!section) return [];
  const lines = section.split(/\r?\n/).filter(line=>line.startsWith('- '));
  const readable = lines.filter(line=>!line.startsWith('- [x]'));
  return (readable.length ? readable : lines).slice(0,4).map(line=>line.slice(2)
    .replace(/^\[x\] \*\*.*?— /,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/\*\*|`/g,'').slice(0,350));
}

class Welcome {
  constructor(folder,root,version,automatic) {
    this.file = path.join(folder,'welcome.json');
    this.version = version;
    this.notes = [];
    try { this.notes = highlights(fs.readFileSync(path.join(root,'CHANGELOG.md'),'utf8'),version); }
    catch { /* The About tab also links to the online release history. */ }
    if (!automatic) return;
    let previous;
    if (fs.existsSync(this.file)) {
      try { previous = JSON.parse(fs.readFileSync(this.file,'utf8')).version; }
      catch { /* Keep the display selection intact on damaged metadata. */ }
    }
    const configured = fs.existsSync(path.join(folder,'deck-navigation.json')) || fs.existsSync(this.file);
    if (previous !== version) this.pending = configured ? 'notes' : 'setup';
  }
  seen() {
    if (!this.pending) return;
    writeAtomic(this.file,JSON.stringify({version:this.version}));
    this.pending = null;
  }
}
module.exports = {Welcome,highlights};
