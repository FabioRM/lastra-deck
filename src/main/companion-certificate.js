'use strict';

const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {X509Certificate} = require('node:crypto');
const {isIPv4} = require('node:net');
const fs = require('node:fs/promises');
const path = require('node:path');
const tls = require('node:tls');
const {writeAtomic} = require('./write-atomic');

// Generate in memory. Never install a CA or change the Windows certificate store.
const script = [
  "$ErrorActionPreference='Stop'",
  '$rsa = [System.Security.Cryptography.RSACng]::new(2048)',
  "$req = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=Lastra Companion', $rsa, [System.Security.Cryptography.HashAlgorithmName]::SHA256, [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)",
  '$san = [System.Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()',
  '$san.AddIpAddress([System.Net.IPAddress]::Parse($env:LASTRA_PANEL_ADDRESS))',
  '$req.CertificateExtensions.Add($san.Build())',
  '$now = [DateTimeOffset]::UtcNow',
  '$cert = $req.CreateSelfSigned($now.AddMinutes(-5), $now.AddDays(90))',
  "[Console]::WriteLine([Convert]::ToBase64String($cert.Export('Cert')))",
  "[Console]::WriteLine([Convert]::ToBase64String($cert.Export('Pfx')))",
  '$cert.Dispose(); $rsa.Dispose()',
].join('\n');

async function generate(address) {
  if (!isIPv4(address) || process.platform !== 'win32') throw Error('Provide a TLS certificate and key.');
  const exe = path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const {stdout} = await promisify(execFile)(exe,['-NoProfile','-NonInteractive','-Command',script],{
    windowsHide:true,timeout:15000,maxBuffer:64000,env:{...process.env,LASTRA_PANEL_ADDRESS:address},
  });
  const [cert,pfx] = stdout.trim().split(/\r?\n/);
  return {cert,pfx};
}

function verified(address,cert,options) {
  const x509 = new X509Certificate(cert);
  if (!x509.checkIP(address) || Date.parse(x509.validTo) <= Date.now() ||
      Date.parse(x509.validFrom) > Date.now()) throw Error('The certificate must match the selected IP address and date.');
  tls.createSecureContext(options);
  return {fingerprint:x509.fingerprint256,options};
}

async function certificate(folder,address,storage) {
  const files = await fs.readdir(folder);
  if (files.includes('companion-cert.pem') || files.includes('companion-key.pem')) {
    const cert = await fs.readFile(path.join(folder,'companion-cert.pem'));
    const key = await fs.readFile(path.join(folder,'companion-key.pem'));
    return verified(address,cert,{cert,key});
  }
  if (!await storage?.isAsyncEncryptionAvailable()) throw Error('Protected storage unavailable. Provide a TLS certificate and key.');
  const file = path.join(folder,'companion-certificate.dat');
  const load = data => verified(address,Buffer.from(data.cert,'base64'),{pfx:Buffer.from(data.pfx,'base64')});
  if (files.includes('companion-certificate.dat')) {
    const data = JSON.parse((await storage.decryptStringAsync(await fs.readFile(file))).result);
    if (data.address === address && Date.parse(new X509Certificate(Buffer.from(data.cert,'base64')).validTo) > Date.now()) {
      return load(data);
    }
  }
  const data = await generate(address);
  const result = load(data);
  writeAtomic(file,await storage.encryptStringAsync(JSON.stringify({address,...data})));
  return result;
}

module.exports = {generate,certificate,verified};
