"""Offline tests for the FRED source chain and date alignment."""
from unittest.mock import patch
from src.fetch.macro import fred_macro as m
from src import dataio, serve


def verify():
    s = dataio.load_data()
    rows = s['macroNative']
    for k, row in rows.items():
        assert row['values']
        assert all(s[k][i] == row['values'][d] for i, d in enumerate(s['dates']) if d in row['values'])
    with patch.object(m, 'fetch_fred_csv', side_effect=[{'2024-01-02': 101}, {}, {}]), patch.object(
            m, '_curl', side_effect=['  #2024-01-01| 4.12\n#2024-01-02| .\n', '<html>maintenance</html>']):
        result = m.fetch_native("2024-01-01", {'dgs10': rows['dgs10']})
        assert result['dxy']['source'] == 'CSV'
        assert result['dff']['values'] == {'2024-01-01': 4.12}
        assert result['dgs10']['cached'] and result['dgs10']['values'] == rows['dgs10']['values']
    with patch.object(serve, '_curl_json', side_effect=[
            ValueError('maintenance'), {'observations': [{'date': '2024-01-02', 'value': '4.12'}]}]):
        assert serve._proxy_fred('', ['DTWEXBGS', 'DFF'], '2024-01-01') == {
            'map': {'2024-01-02': {'DFF': 4.12}}}
    print("FRED native observations, fallback and cache OK")


if __name__ == '__main__':
    verify()
