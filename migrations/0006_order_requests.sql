CREATE TABLE IF NOT EXISTS order_requests (
      request_hash TEXT PRIMARY KEY,
      order_no TEXT NOT NULL UNIQUE,
      user_id TEXT,
      body_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (order_no) REFERENCES orders(order_no) ON DELETE CASCADE
    );
