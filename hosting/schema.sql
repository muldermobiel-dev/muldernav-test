CREATE TABLE IF NOT EXISTS muldernav_state (
    id INT PRIMARY KEY,
    payload LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- install.php creates the initial row inside the configured database.
