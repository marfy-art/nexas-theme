// Codes for QrTest: short and long names, Bangla, special signs. Wi-Fi codes always need size 2 or more, so size 1 is left out
import { qr } from '../../share/qr.mjs'
import { wifiText } from '../../share/hotspot.mjs'
const rows = ['http://192.168.0.5:8790/#abcdefghijklmnopqrstuv', wifiText('Test; Wi-Fi', 'secret:12'), wifiText('DESKTOP-ABC 1234', 'a1b2c3d4'), wifiText('আমার ল্যাপটপ', 'পাসওয়ার্ড12'), wifiText('N'.repeat(32), 'p'.repeat(50)), 'y'.repeat(26), 'z'.repeat(42), 'w'.repeat(62), 'v'.repeat(84), 'u'.repeat(106)]
for (const t of rows) console.log(Buffer.from(t).toString('base64') + '\t' + qr(t).map(r => r.map(x => (x ? 1 : 0)).join('')).join(','))
