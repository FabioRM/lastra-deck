'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {read} = require('../../src/shared/widget-packages');
const {packagePages} = require('../../src/shared/page-builder');

function output(file,data) {
  fs.writeFileSync(file,JSON.stringify(data,null,2) + '\n',{flag:'wx'});
  console.log('Created ' + file);
}

function main([command,source,destination]) {
  if (!source || !['init','validate','preview','package','inspect-icue'].includes(command)) {
    throw Error('Use init <directory>, validate <manifest>, preview <manifest>, inspect-icue <manifest> or package <manifest> <output.lastrawidget>');
  }
  if (command === 'init') {
    fs.mkdirSync(source,{recursive:true});
    return output(path.join(source,'manifest.json'),require('./sample/manifest.json'));
  }
  const stat = fs.lstatSync(source);
  if (!stat.isFile() || stat.size > 65536) throw Error('Choose a JSON file up to 64 KiB.');
  const result = read(fs.readFileSync(source,'utf8'));
  const {manifest,warnings} = result;
  const plan = packagePages({pages:[]},manifest.name,result);
  console.log(manifest.name + ' · ' + manifest.id + ' · ' + manifest.version);
  for (const note of new Set(plan.requirements)) console.log('  ' + note);
  if (command === 'inspect-icue' && !warnings.length) throw Error('Choose an iCUE manifest.');
  if (command === 'preview' || command === 'inspect-icue') {
    for (const page of plan.pages) {
      console.log('\n' + page.name);
      const grid = Array.from({length:3},() => Array(6).fill('·'));
      for (const {type,settings,layout} of page.widgets) {
        const {column,row,cols,rows} = layout;
        for (let y=row;y<row+rows;y++) for (let x=column;x<column+cols;x++) grid[y][x] = type;
        console.log(type,settings);
      }
      page.keys.forEach((key,i) => { if (key) grid[Math.floor(i/6)][i%6] = key.action.key; });
      console.table(grid);
    }
  }
  if (command === 'package') {
    if (warnings.length) throw Error('Review iCUE replacements using the editor before adding them.');
    if (!destination?.endsWith('.lastrawidget')) throw Error('Choose an output file ending in .lastrawidget');
    const encoded = JSON.stringify(manifest) + '\n';
    read(encoded);
    fs.writeFileSync(destination,encoded,{flag:'wx'});
    console.log('Created ' + destination);
  }
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = {main};
