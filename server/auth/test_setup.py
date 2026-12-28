import unittest
from urllib.parse import unquote, urlsplit
from setup import parse_file


class FileSetup(unittest.TestCase):
    def test_raw_password(self):
        text = '# Test\r\nSHARED_USERNAME=demo\r\nSHARED_PASSWORD=a=b#c d\r\nGATEWAY_SECRET=x\r\n'
        raw = 'p@$#=/%: ?+\\'
        config = parse_file(text + 'DB_PASSWORD=' + raw + '\nDATABASE_URL=')
        self.assertEqual(config['password'], 'a=b#c d')
        self.assertEqual(unquote(urlsplit(config['connectionString']).password), raw)
        self.assertEqual(parse_file(text + 'DATABASE_URL=original')['connectionString'], 'original')
        for invalid in ['DB_PASSWORD=x\nDATABASE_URL=y', 'DB_PASSWORD=', 'DB_PASSWORD=x\nDB_PASSWORD=y', 'unexpected=value']:
            with self.assertRaises(ValueError):
                parse_file(text + invalid)


if __name__ == '__main__':
    unittest.main()
