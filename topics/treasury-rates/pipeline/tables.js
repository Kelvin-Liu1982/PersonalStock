function table(id, headings, rows) {
  const header = headings.map(title => '<th>' + title + '</th>').join('');
  const body = rows.map(row => {
    const cells = row.map(value => '<td>' + value + '</td>').join('');
    return '<tr>' + cells + '</tr>';
  }).join('');
  document.getElementById(id).innerHTML =
    '<table><thead><tr>' + header + '</tr></thead><tbody>' + body + '</tbody></table>';
}

function save(rows, name) {
  const csv = [Object.keys(rows[0]), ...rows.map(Object.values)]
    .map(row => row.join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff', csv], {type:'text/csv;charset=utf-8'}));
  link.download = csvPrefix + name + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
