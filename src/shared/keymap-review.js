'use strict';

// Compare selected exports in memory. An observation can never become an action.
{
  function fold(value) {
    return String(value ?? '').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
  }

  function chord(value) {
    return fold(value).replace(/\bcontrol\b/g,'ctrl').replace(/\bwindows\b/g,'win')
      .replace(/\bescape\b/g,'esc').replace(/\s*\+\s*/g,'+')
      .split(/\s+then\s+/).map(part => {
        const keys = part.split('+');
        if (keys.some(key => !key) || !keys.slice(0,-1).every(key => ['ctrl','shift','alt','win'].includes(key))) return part;
        return [...keys.slice(0,-1).sort(),keys.at(-1)].join('+');
      }).join(' then ');
  }

  function parseTable(text) {
    const lines = text.split(/\r\n?|\n/).filter(line => line.trim());
    if (!lines.length || lines.length > 20001) throw Error('rows');
    const separator = lines[0].includes('\t') ? '\t' : ',';
    function cells(line) {
      if (line.length > 4096) throw Error('length');
      const fields = [];
      let word = '', quoted = false, closed = false;
      for (let i=0; i<line.length; i++) {
        const c = line[i];
        if (quoted) {
          if (c !== '"') word += c;
          else if (line[i+1] === '"') { word += '"'; i++; }
          else { quoted = false; closed = true; }
        } else if (c === separator) {
          fields.push(word.trim());
          word = ''; closed = false;
        } else if (closed && c.trim()) throw Error('quote');
        else if (c === '"' && !word.trim() && !closed) quoted = true;
        else word += c;
      }
      if (quoted) throw Error('quote');
      fields.push(word.trim());
      return fields;
    }
    const header = cells(lines[0]).map(fold);
    const column = (...names) => {
      const first = header.findIndex(name => names.includes(name));
      if (first >= 0 && header.slice(first+1).some(name => names.includes(name))) throw Error('duplicate headings');
      return first;
    };
    if (new Set(header).size !== header.length) throw Error('duplicate headings');
    const label = column('command','action','name','comando','azione','nome');
    const shortcut = column('keys','shortcut','key','binding','scorciatoia','tasti','scelta rapida');
    const context = column('context','panel','section','contesto','pannello','sezione');
    const when = column('when','condition','quando');
    if (label < 0 || shortcut < 0 || lines.length === 1) throw Error('columns');
    return lines.slice(1).map(line => {
      const row = cells(line);
      if (row.length !== header.length || !row[label]) throw Error('columns');
      return { label:row[label], shortcut:row[shortcut], context:row[context] ?? '', when:row[when] ?? '' };
    });
  }

  // VS Code family exports permit comments and trailing commas. Keep quoted
  // command identifiers and when expressions byte-for-byte, and never eval.
  function jsonBindings(text) {
    let source = '', string = false;
    for (let i=0; i<text.length; i++) {
      const c = text[i];
      if (string) {
        source += c;
        if (c === '\\') source += text[++i];
        else if (c === '"') string = false;
      } else if (c === '"') { source += c; string = true; }
      else if (c === '/' && text[i+1] === '/') {
        while (i+1 < text.length && !/[\n\r]/.test(text[i+1])) i++;
        source += ' ';
      } else if (c === '/' && text[i+1] === '*') {
        i = text.indexOf('*/',i+2);
        if (i < 0) throw Error('comment');
        i++; source += ' ';
      } else {
        if (c === ']' || c === '}') {
          let last = source.length - 1;
          while (last >= 0 && /\s/.test(source[last])) last--;
          if (source[last] === ',') source = source.slice(0,last);
        }
        source += c;
      }
    }
    const rows = JSON.parse(source);
    if (!Array.isArray(rows) || !rows.length || rows.length > 20000) throw Error('rows');
    return rows.map(({command,key,when = '',args}) => {
      if (typeof command !== 'string' || !command.trim() || typeof key !== 'string' || typeof when !== 'string') throw Error('keys');
      if (command.length + key.length + when.length > 4096 || command.trim() !== command || command === '-') throw Error('command');
      return { label:command.replace(/^-/,'').trim(), shortcut:key.trim().replace(/\s+/g,' then '), context:'',
        when:when.trim(), remove:command.startsWith('-'), hasArgs:args !== undefined, byId:true };
    });
  }
  // Claude's file maps physical keys to commands within each context.
  // A null value removes the key, so look up the catalog by key in that
  // context instead of treating it as an unspecified action.
  function claudeEntries(source) {
    const {bindings} = JSON.parse(source);
    if (!Array.isArray(bindings) || !bindings.length || bindings.length>20000) throw Error('blocks');
    const entries=[];
    const contexts=new Map([['Chat','composer'],['PermissionPrompt','permission'],['Task','tasks']]);
    for (const {context:name,bindings:keys} of bindings) {
      if (typeof name!=='string' || !/^[a-zA-Z][a-zA-Z0-9]{0,80}$/.test(name) ||
          !keys || typeof keys!=='object' || Array.isArray(keys)) throw Error('context');
      const context=contexts.get(name) ?? name.replace(/([a-z])([A-Z])/g,'$1-$2').toLowerCase();
      for (const [key,label] of Object.entries(keys)) {
        if (key.length>256 || !key.trim() || (label!==null && (typeof label!=='string' ||
            !label.trim() || label.length>512)) || entries.length>=20000) throw Error('binding');
        const shortcut=key.trim().replace(/\s+/g,' then ');
        entries.push({label:label ?? key,shortcut,context,when:'',byId:true,remove:label===null,byKey:label===null});
      }
    }
    if (!entries.length) throw Error('empty');
    return entries;
  }

  // Read only a keymap excerpt. Reject other tables, duplicate actions and
  // unsupported TOML forms instead of guessing at a user's effective config.
  function codexEntries(source) {
    const entries=[], seen=new Set(), sections=new Set();
    let prefix='';
    const names=new Map([['page-down','PageDown'],['page-up','PageUp'],['minus','-'],['comma',','],
      ['period','.'],['slash','/'],['backslash','\\'],['left-bracket','['],['right-bracket',']']]);
    function notation(raw) {
      const mods=[];
      while (/^(ctrl|alt|shift|super)-/i.test(raw)) {
        const part=raw.slice(0,raw.indexOf('-')).toLowerCase();
        mods.push(part==='super' ? 'win' : part);
        raw=raw.slice(part.length+1);
      }
      if (!raw || /\s/.test(raw)) throw Error('key');
      return [...mods,names.get(raw) ?? raw].join('+');
    }
    for (const line of source.split(/\r\n?|\n/)) {
      if (line.length>4096) throw Error('line');
      let value='',quote='';
      for(let i=0;i<line.length;i++) {
        const c=line[i];
        if (!quote && c==='#') break;
        if (quote==='"' && c==='\\') {value+=c+line[++i];continue;}
        if (quote===c) quote='';
        else if (!quote && (c==='"' || c==="'")) quote=c;
        value+=c;
      }
      value=value.trim();
      if (!value) continue;
      const section=/^\[(tui\.keymap(?:\.[a-z_]+)?)\]$/.exec(value);
      if (section) {
        if (sections.has(section[1])) throw Error('section');
        sections.add(section[1]);
        prefix=section[1]+'.';
        continue;
      }
      const eq=value.indexOf('=');
      const label=prefix+value.slice(0,eq).trim();
      const parts=/^tui\.keymap\.([a-z_]+)\.[a-z_][a-z0-9_]*$/.exec(label);
      if (quote || eq<1 || !parts || seen.has(label)) throw Error('action');
      seen.add(label);
      const right=value.slice(eq+1).trim();
      const array=right.startsWith('[');
      if (array && !right.endsWith(']')) throw Error('array');
      let rest=array ? right.slice(1,-1).trim() : right;
      if (!array && !rest) throw Error('missing');
      const keys=[];
      while (rest) {
        const key=/^(?:"(?:[^"\\]|\\.)*"|'[^']*')/.exec(rest)?.[0];
        if (!key) throw Error('string');
        keys.push(notation(key[0]==='"' ? JSON.parse(key) : key.slice(1,-1)));
        rest=rest.slice(key.length).trim();
        if (!rest) break;
        if (!array || rest[0]!==',') throw Error('separator');
        rest=rest.slice(1).trim();
      }
      for (const shortcut of keys.length ? keys : ['']) {
        if (entries.length>=20000) throw Error('rows');
        entries.push({label,context:parts[1].replaceAll('_','-'),when:'',shortcut,byId:true});
      }
    }
    if (!entries.length) throw Error('empty');
    return entries;
  }

  function compare(pack, text) {
    if (!pack?.keys?.length || typeof text !== 'string' || text.length > 4194304 || text.includes('\0')) throw Error('input');
    const source = text.replace(/^\uFEFF/,'').trimStart();
    const claude = source.startsWith('{') && pack.id==='claude-code-terminal';
    const codex = pack.id==='codex-cli' && /^(?:#|\[?tui\.keymap[.\]])/.test(source);
    const json = claude || (!codex && (source.startsWith('[') || source.startsWith('/')));
    const entries = claude ? claudeEntries(source) : codex ? codexEntries(source)
      : json ? jsonBindings(source) : parseTable(source);
    const index = new Map(), referenced = new Set(), rows = [];
    let workload = 0;
    const items = pack.keys.flatMap((key,position) => {
      const b = key.binding;
      if (b && b.platform !== 'windows' && b.hostPlatform !== 'windows') return [];
      const context = b?.context?.split(':').at(-1) || key.group || '';
      const shortcut = b?.kind === 'unassigned' ? '' : key.notation || b?.notation || key.action?.keys;
      if (shortcut === undefined) return [];
      const candidate = { label:key.label, context, when:b?.when ?? '', shortcut, position,
        hasArgs:b?.args !== undefined, command:b?.command };
      const ids = ['name:'+fold(key.label), ...(b?.command ? ['id:'+b.command] : [])];
      if (claude && b?.command?.includes(':') && shortcut) ids.push('key:'+chord(shortcut));
      for (const id of ids) {
        if (!index.has(id)) index.set(id,[]);
        index.get(id).push(candidate);
      }
      return [candidate];
    });
    for (const entry of entries) {
      const id = entry.byKey ? 'key:'+chord(entry.shortcut) : entry.byId ? 'id:'+entry.label : 'name:'+fold(entry.label);
      const group = index.get(id) ?? [];
      workload += group.length;
      if (workload > 500000) throw Error('ambiguous');
      const options = group.filter(item =>
        (!entry.context || fold(item.context) === fold(entry.context)) &&
        (!entry.when || item.when === entry.when));
      const observed = chord(entry.shortcut);
      const eligible = options.filter(item => !item.hasArgs && !entry.hasArgs && (!item.when || entry.when));
      const exact = eligible.filter(item => chord(item.shortcut) === observed);
      const scopes = new Set(options.map(item => JSON.stringify([item.context,item.when,item.command])));
      let status = 'unknown';
      if (group.length) {
        if (!options.length || scopes.size !== 1 || (!exact.length && eligible.length !== options.length) || exact.length > 1) status = 'ambiguous';
        else if (entry.remove) status = exact.length ? 'removed' : 'ambiguous';
        else if (exact.length === 1) status = 'same';
        else status = entry.shortcut ? 'changed' : 'unassigned';
      }
      for (const item of exact.length ? exact : options) referenced.add(item);
      const matches = options.length ? options : group;
      const defaults = [...new Set(matches.map(item => item.shortcut))];
      const scopesFound = [...new Set(matches.map(item => [item.context, item.when].filter(Boolean).join(' · ')).filter(Boolean))];
      const label=entry.byKey && status==='removed' ? exact[0].command : entry.label;
      rows.push({ ...entry, label, status, defaults, scopesFound, position: status === 'ambiguous' ? undefined : (exact[0] ?? options[0])?.position });
    }
    // A JSONC user override file is a delta. Absence there means nothing
    // about the effective defaults. Tables may also be partial exports.
    if (!json && !codex) for (const item of items) {
      if (!referenced.has(item)) rows.push({ label:item.label, context:item.context, when:item.when,
        position:item.position, status:'absent', defaults:[item.shortcut], shortcut:'' });
    }
    return { rows, json };
  }

  const api = { compare };
  if (typeof module === 'object') module.exports = api;
  else window.LastraKeymapReview = api;
}
