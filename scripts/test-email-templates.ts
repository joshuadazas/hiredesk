/**
 * Template escaping checks (spec 05).
 * Run: npm run test:email-templates
 */

import {
  escapeHtml,
  renderRejectionEmail,
  renderVideoRequestEmail,
  safeBookingHref,
} from '../src/lib/email/templates'

let passed = 0
let failed = 0

function assert(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`✅ ${name}`)
    passed += 1
  } else {
    console.log(`❌ ${name}`)
    if (detail) console.log(`   ${detail}`)
    failed += 1
  }
}

const xssName = '<script>alert(1)</script>'
const xssName2 = '"><img src=x onerror=alert(1)>'

assert('escapeHtml script tag', escapeHtml(xssName) === '&lt;script&gt;alert(1)&lt;/script&gt;')
assert('escapeHtml img injection', !escapeHtml(xssName2).includes('<img'))

const rejection = renderRejectionEmail(xssName, 'Engineer <test>')
assert('rejection html has no raw script', !rejection.html.includes('<script>'))
assert('rejection html escapes name', rejection.html.includes('&lt;script&gt;'))

const video = renderVideoRequestEmail(xssName2, 'Role', 'token-abc')
assert('video html has no raw img tag', !video.html.includes('<img'))
assert('video action_url set', video.action_url?.includes('/video/token-abc') === true)

assert('safeBookingHref accepts https', safeBookingHref('https://cal.com/x') !== null)
assert('safeBookingHref rejects javascript', safeBookingHref('javascript:alert(1)') === null)
assert('safeBookingHref rejects invalid', safeBookingHref('not a url') === null)

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed > 0 ? 1 : 0)