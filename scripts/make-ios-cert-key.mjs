/**
 * iOS 배포 인증서용 비밀 키 만들기 (윈도우에서도 그대로 됩니다)
 * ---------------------------------------------------------------
 *     npm run ios:cert-key
 *
 * 홈 폴더(C:\Users\<나>\janbyeol-keys\)에 ios_distribution_private_key.pem 을 만듭니다.
 * 이 파일 내용 전체를 Codemagic 의 CERTIFICATE_PRIVATE_KEY (Secret) 에 붙여넣으세요.
 * Codemagic 이 이 키로 애플 배포 인증서를 만들고, 다음 빌드부터는 같은 인증서를 다시 씁니다.
 *
 * ⚠️ 이 파일은 비밀번호와 같습니다.
 *    · 프로젝트 폴더나 git 에 넣지 마세요 (그래서 홈 폴더에 만듭니다)
 *    · 잃어버려도 큰일은 아니지만(새로 만들면 인증서도 새로 생김), 안전한 곳에 백업해 두세요
 */

import { generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const dir = join(homedir(), 'janbyeol-keys')
const file = join(dir, 'ios_distribution_private_key.pem')

if (existsSync(file)) {
  console.log(`이미 키가 있습니다: ${file}`)
  console.log('새로 만들려면 그 파일을 지우고 다시 실행하세요. (인증서도 새로 만들어집니다)')
  process.exit(0)
}

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, // -----BEGIN RSA PRIVATE KEY-----
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})

mkdirSync(dir, { recursive: true })
writeFileSync(file, privateKey, { mode: 0o600 })

console.log('✓ 만들었습니다:')
console.log('   ' + file)
console.log('')
console.log('메모장으로 열어 -----BEGIN 부터 -----END ... KEY----- 까지 전부 복사해')
console.log('Codemagic → 앱 → Environment variables → janbyeol_env 그룹의 CERTIFICATE_PRIVATE_KEY 에 넣으세요 (Secret 체크).')
