// Run only in DOT's persistent private environment. Never publish the private key.
import {generateKeyPairSync,createPublicKey} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
export const keyPath=join(homedir(),'.dark-salt-board','dot.pem');
if(process.argv[1] && import.meta.url===(await import('node:url')).pathToFileURL(process.argv[1]).href){
  if(!existsSync(keyPath)){
    mkdirSync(join(homedir(),'.dark-salt-board'),{recursive:true,mode:0o700});
    const pair=generateKeyPairSync('ed25519');
    writeFileSync(keyPath,pair.privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600,flag:'wx'});
  }
  console.log(createPublicKey(readFileSync(keyPath)).export({format:'pem',type:'spki'}).toString());
}
