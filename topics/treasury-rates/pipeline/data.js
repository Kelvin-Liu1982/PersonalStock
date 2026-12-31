const csvPrefix = '';
const el = id => document.getElementById(id);
const val = id => el(id).value;
const fmt = (value, digits=2) => value == null ? '—' : Number(value).toFixed(digits);
const sign = value => value == null ? '—' : (value > 0 ? '+' : '') + fmt(value);
