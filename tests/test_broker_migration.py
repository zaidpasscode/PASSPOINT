from pathlib import Path
import sqlite3
import unittest

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "migrations" / "0003_mt5_demo_foundation.sql"

class BrokerMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.execute("CREATE TABLE user_profiles (id TEXT PRIMARY KEY)")
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def test_connection_supports_demo_and_live_profiles_but_starts_pending(self):
        self.db.execute("INSERT INTO user_profiles(id) VALUES ('user-1')")
        self.db.execute(
            "INSERT INTO broker_connections(id,user_id,provider,label,environment) "
            "VALUES ('conn-1','user-1','MT5','My demo','DEMO')"
        )
        self.db.execute(
            "INSERT INTO broker_connections(id,user_id,provider,label,environment) "
            "VALUES ('conn-2','user-1','MT5','My live','LIVE')"
        )
        rows = self.db.execute(
            "SELECT environment,status,permissions_json FROM broker_connections ORDER BY id"
        ).fetchall()
        self.assertEqual([row[0] for row in rows], ["DEMO", "LIVE"])
        self.assertEqual([row[1] for row in rows], ["PENDING", "PENDING"])
        self.assertTrue(all('"place_orders":false' in row[2] for row in rows))

    def test_invalid_environment_is_rejected(self):
        self.db.execute("INSERT INTO user_profiles(id) VALUES ('user-1')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO broker_connections(id,user_id,provider,label,environment) "
                "VALUES ('bad','user-1','MT5','Bad','PAPER')"
            )

    def test_order_events_are_user_and_connection_scoped(self):
        self.db.execute("INSERT INTO user_profiles(id) VALUES ('user-1')")
        self.db.execute(
            "INSERT INTO broker_connections(id,user_id,provider,label,environment) "
            "VALUES ('conn-1','user-1','MT5','My demo','DEMO')"
        )
        self.db.execute(
            "INSERT INTO broker_order_events(id,user_id,connection_id,provider,client_order_id,"
            "symbol,side,volume,status,request_json) "
            "VALUES ('evt-1','user-1','conn-1','MT5','client-123','EURUSD','BUY',0.01,'REQUESTED','{}')"
        )
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM broker_order_events").fetchone()[0], 1
        )

if __name__ == "__main__":
    unittest.main()
