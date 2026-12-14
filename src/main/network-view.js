// @ts-check
'use strict';

const {sharedPowerShell} = require('./powershell-worker');

// Read local counters only while Service health is visible. Match adapter IDs
// across reads so newly connected interfaces and counter resets add no spikes.
const COUNTERS = `
$rows = @(
  foreach ($nic in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
    if ($nic.OperationalStatus -ne 'Up' -or $nic.NetworkInterfaceType -eq 'Loopback') { continue }
    try {
      $counter = $nic.GetIPStatistics()
      [PSCustomObject]@{ id = $nic.Id; rx = $counter.BytesReceived; tx = $counter.BytesSent }
    } catch { continue }
  }
)
ConvertTo-Json -InputObject $rows -Compress`;

function traffic(previous,current) {
  const ms = current.at - previous?.at;
  if (!Number.isFinite(ms) || ms < 500 || ms > 15000) return null;
  let received = 0, sent = 0, count = 0;
  const before = new Map(previous.rows.map(row => [row.id,row]));
  for (const row of current.rows) {
    const old = before.get(row.id);
    if (!old || ![old.rx,old.tx,row.rx,row.tx].every(n => Number.isSafeInteger(n) && n >= 0) ||
        row.rx < old.rx || row.tx < old.tx) continue;
    count++;
    received += row.rx - old.rx;
    sent += row.tx - old.tx;
  }
  return count ? {down:Math.round(received * 1000 / ms), up:Math.round(sent * 1000 / ms), count} : null;
}

async function counters() {
  const output = await sharedPowerShell().run(COUNTERS,{timeout:2500,maxBuffer:65536});
  const rows = JSON.parse(output);
  if (!Array.isArray(rows)) throw Error('Network counters unavailable.');
  return rows;
}

class NetworkView {
  constructor(health,{visible,read = counters,now = Date.now}) {
    this.health = health;
    this.visible = visible;
    this.read = read;
    this.now = now;
  }

  change(command) { return this.health.change(command); }

  async snapshot() {
    if (this.visible() && (!this.last || this.now() - this.last.at >= 1500) && !this.pending) {
      this.pending = true;
      try {
        const rows = await this.read();
        const sample = {rows,at:this.now()};
        this.rates = traffic(this.last,sample);
        this.last = sample;
      } catch {
        this.last = {rows:[],at:this.now()};
        this.rates = null;
      } finally { this.pending = false; }
    }
    const state = this.health.snapshot();
    return this.visible() && this.rates ? {...state,traffic:this.rates} : state;
  }
}

module.exports = {NetworkView,traffic,counters};
