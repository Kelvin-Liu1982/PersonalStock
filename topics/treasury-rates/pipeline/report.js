const csvPrefix = basis;
const $ = id => document.getElementById(id);
const uniq = values => [...new Set(values)];
const opts = (id, values) => $(id).innerHTML = uniq(values).map(value => '<option>' + value + '</option>').join('');
