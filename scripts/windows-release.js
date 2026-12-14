'use strict';

const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {parseArgs}=require('node:util');
const yaml=require('yaml');
const {version}=require('../package.json');

const name='FabioRM.Lastra';
const repository='https://github.com/FabioRM/lastra-deck';

function manifests(release,sha256) {
  if(!/^\d+\.\d+\.\d+$/.test(release) || !/^[0-9a-f]{64}$/i.test(sha256)) throw Error('Invalid release identity');
  const common={PackageIdentifier:name,PackageVersion:release};
  const document=(type,data)=>({...common,...data,ManifestType:type,ManifestVersion:'1.12.0'});
  return {
    [name+'.yaml']:document('version',{DefaultLocale:'en-US'}),
    [name+'.installer.yaml']:document('installer',{
      InstallerType:'nullsoft',Scope:'user',UpgradeBehavior:'install',
      Installers:[{Architecture:'x64',InstallerUrl:repository+'/releases/download/v'+release+'/Lastra-Setup-'+release+'.exe',
        InstallerSha256:sha256.toUpperCase()}],
    }),
    [name+'.locale.en-US.yaml']:document('defaultLocale',{
      PackageLocale:'en-US',Publisher:'Fabio Angeletti',PublisherUrl:'https://github.com/FabioRM',
      PackageName:'Lastra',PackageUrl:repository,License:'MIT',
      ShortDescription:'Touchscreen macro deck and dashboard for the CORSAIR XENEON EDGE.',
      ReleaseNotesUrl:repository+'/releases/tag/v'+release,
    }),
  };
}

function checkRelease(meta,bytes,release) {
  const file='Lastra-Setup-'+release+'.exe';
  const sha512=createHash('sha512').update(bytes).digest('base64');
  if(meta.version!==release || meta.path!==file || meta.sha512!==sha512 || meta.files?.length!==1
    || meta.files[0].url!==file || meta.files[0].size!==bytes.length || meta.files[0].sha512!==sha512) {
    throw Error('Installer version, size or SHA-512 does not match latest.yml');
  }
  return createHash('sha256').update(bytes).digest('hex').toUpperCase();
}

function signature(file) {
  const command=[
    "$ErrorActionPreference='Stop'",
    // A PowerShell 7 parent can pass incompatible security modules to Windows PowerShell.
    "$env:PSModulePath=$PSHOME+'\\Modules'",
    '$sign=Get-AuthenticodeSignature -LiteralPath $env:LASTRA_RELEASE_FILE',
    "if($sign.Status -ne 'Valid' -or !$sign.SignerCertificate) { throw 'A trusted signature is required' }",
    '$cert=$sign.SignerCertificate',
    '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8',
    '@{publisher=$cert.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName,$false);thumbprint=$cert.Thumbprint} | ConvertTo-Json -Compress',
  ].join(';');
  return JSON.parse(execFileSync(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',command],{windowsHide:true,encoding:'utf8',env:{...process.env,LASTRA_RELEASE_FILE:file}}).replace(/^\uFEFF/,''));
}

function checkPublisher(feed,installer,app) {
  const publishers=[].concat(feed.publisherName ?? []);
  if(!installer.thumbprint || installer.thumbprint!==app.thumbprint || !installer.publisher || app.publisher!==installer.publisher ||
      publishers.length!==1 || publishers[0]!==installer.publisher || feed.provider!=='github' ||
      feed.owner!=='FabioRM' || feed.repo!=='lastra-deck') throw Error('Installer, app and update publisher must match');
}

// Exercise the exact verifier used by the pinned NSIS updater, including a
// negative control. A verifier that silently skips both checks must fail the gate.
async function checkUpdater(file,publisher,verify=require('electron-updater/out/windowsExecutableCodeSignatureVerifier').verifySignature) {
  if(!publisher || typeof publisher!=='string') throw Error('Expected a signed publisher');
  const logger={info(){},warn(){},error(){}};
  const mismatch=await verify([publisher+' (Lastra mismatch control)'],file,logger);
  if(typeof mismatch!=='string' || !mismatch.trim()) throw Error('Updater did not reject the wrong publisher');
  if(await verify([publisher],file,logger)!==null) throw Error('Updater did not accept the signed publisher');
}

async function prepare({folder,previewDigest}) {
  const source=path.resolve(folder ?? 'out');
  const read=file=>yaml.parse(fs.readFileSync(path.join(source,file),'utf8'),{maxAliasCount:0});
  const installer=path.join(source,'Lastra-Setup-'+version+'.exe');
  const digest=checkRelease(read('latest.yml'),fs.readFileSync(installer),version);
  if(previewDigest!==undefined) {
    if(previewDigest.toUpperCase()!==digest) throw Error('Published SHA-256 does not match local installer');
    console.log('Manifest preview only. Signing checks were not run.');
  } else {
    const signed=signature(installer);
    checkPublisher(read('win-unpacked/resources/app-update.yml'),signed,
      signature(path.join(source,'win-unpacked','Lastra.exe')));
    await checkUpdater(installer,signed.publisher);
    const latest=checkRelease(read('latest.yml'),fs.readFileSync(installer),version);
    if(latest!==digest) throw Error('Installer changed during verification');
  }
  const stage=fs.mkdtempSync(path.join(source,previewDigest?'winget-preview-':'winget-signed-'));
  const directory=path.join(stage,'manifests','f','FabioRM','Lastra',version);
  fs.mkdirSync(directory,{recursive:true});
  for(const [file,data] of Object.entries(manifests(version,digest))) {
    const header='# yaml-language-server: $schema=https://aka.ms/winget-manifest.'+data.ManifestType+'.'+data.ManifestVersion+'.schema.json\n';
    fs.writeFileSync(path.join(directory,file),header+yaml.stringify(data),{flag:'wx'});
  }
  console.log(directory);
  return directory;
}

if(require.main===module) {
  const {values}=parseArgs({options:{folder:{type:'string'},'preview-digest':{type:'string'}}});
  prepare({folder:values.folder,previewDigest:values['preview-digest']}).catch(error=>{
    console.error(error.message);
    process.exitCode=1;
  });
}
module.exports={manifests,checkRelease,checkPublisher,checkUpdater,signature};
