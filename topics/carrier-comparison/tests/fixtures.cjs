const path = require('node:path');
const fs = require('node:fs');

exports.readText = (file, encoding = 'utf8') => {
  const base = file === 'annual.json' || file.startsWith('../') ? '..' : '../src';
  return fs.readFileSync(path.resolve(__dirname, base, file), encoding);
};
