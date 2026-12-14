package com.watchparty.account;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;

import java.io.IOException;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;

import static com.watchparty.account.AccountController.Account;
import static com.watchparty.account.AccountController.Database;

interface AccountStorage extends AutoCloseable {
    Account find(String username) throws IOException;
    boolean replace(String username, Account expected, Account next) throws IOException;
    boolean secureCookie();
    @Override default void close() {}

    static AccountStorage local(ObjectMapper json, String location) throws IOException {
        return new FileStorage(json, Path.of(location).toAbsolutePath());
    }

    static AccountStorage postgres(ObjectMapper json, String url, String username, String password) {
        return new PostgresStorage(json, url, username, password);
    }

    final class FileStorage implements AccountStorage {
        private final ObjectMapper json;
        private final Path file;
        private final Map<String, Account> accounts;

        FileStorage(ObjectMapper json, Path file) throws IOException {
            this.json = json;
            this.file = file;
            accounts = Files.exists(file) ? new HashMap<>(json.readValue(file.toFile(), Database.class).accounts()) : new HashMap<>();
        }

        @Override public synchronized Account find(String username) { return accounts.get(username); }
        @Override public boolean secureCookie() { return false; }

        @Override public synchronized boolean replace(String username, Account expected, Account next) throws IOException {
            if (!Objects.equals(accounts.get(username), expected)) return false;
            Map<String, Account> data = new HashMap<>(accounts);
            data.put(username, next);
            boolean posix = FileSystems.getDefault().supportedFileAttributeViews().contains("posix");
            Path dir = posix ? Files.createDirectories(file.getParent(), PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")))
                    : Files.createDirectories(file.getParent());
            Path temp = posix ? Files.createTempFile(dir, ".accounts-", ".tmp", PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")))
                    : Files.createTempFile(dir, ".accounts-", ".tmp");
            try {
                json.writeValue(temp.toFile(), new Database(data));
                Files.move(temp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                accounts.put(username, next);
                return true;
            } finally {
                Files.deleteIfExists(temp);
            }
        }
    }

    final class PostgresStorage implements AccountStorage {
        private final ObjectMapper json;
        private final HikariDataSource pool;

        PostgresStorage(ObjectMapper json, String url, String username, String password) {
            if (!url.startsWith("jdbc:postgresql://")) throw new IllegalStateException("Invalid PostgreSQL account URL");
            this.json = json;
            HikariConfig config = new HikariConfig();
            config.setJdbcUrl(url);
            config.setUsername(username);
            config.setPassword(password);
            config.setPoolName("xem-cung-accounts");
            config.setMaximumPoolSize(4);
            config.setMinimumIdle(0);
            config.setConnectionTimeout(5000);
            config.addDataSourceProperty("connectTimeout", 5);
            config.addDataSourceProperty("socketTimeout", 8);
            if (!url.contains("sslmode=")) config.addDataSourceProperty("sslmode", "verify-full");
            pool = new HikariDataSource(config);
            try (var connection = pool.getConnection(); var sql = connection.createStatement()) {
                sql.execute("CREATE SCHEMA IF NOT EXISTS xemcung_accounts");
                sql.execute("""
                        CREATE TABLE IF NOT EXISTS xemcung_accounts.library (
                            username varchar(32) PRIMARY KEY,
                            payload jsonb NOT NULL
                        )
                        """);
                sql.execute("REVOKE ALL ON SCHEMA xemcung_accounts FROM PUBLIC");
                sql.execute("REVOKE ALL ON TABLE xemcung_accounts.library FROM PUBLIC");
            } catch (SQLException e) {
                pool.close();
                throw new IllegalStateException("Cannot initialize account storage", e);
            }
        }

        @Override public Account find(String username) throws IOException {
            try (var conn = pool.getConnection();
                 var query = conn.prepareStatement("SELECT payload FROM xemcung_accounts.library WHERE username = ?")) {
                query.setString(1, username);
                try (var result = query.executeQuery()) {
                    return result.next() ? json.readValue(result.getString(1), Account.class) : null;
                }
            } catch (SQLException e) {
                throw new IOException("Could not read account storage", e);
            }
        }

        @Override public boolean replace(String username, Account expected, Account next) throws IOException {
            String sql = expected == null
                    ? "INSERT INTO xemcung_accounts.library (username, payload) VALUES (?, CAST(? AS jsonb)) ON CONFLICT DO NOTHING"
                    : "UPDATE xemcung_accounts.library SET payload = CAST(? AS jsonb) WHERE username = ? AND payload = CAST(? AS jsonb)";
            try (var conn = pool.getConnection(); var statement = conn.prepareStatement(sql)) {
                if (expected == null) {
                    statement.setString(1, username);
                    statement.setString(2, json.writeValueAsString(next));
                } else {
                    statement.setString(1, json.writeValueAsString(next));
                    statement.setString(2, username);
                    statement.setString(3, json.writeValueAsString(expected));
                }
                return statement.executeUpdate() == 1;
            } catch (SQLException e) {
                throw new IOException("Could not write account storage", e);
            }
        }

        @Override public boolean secureCookie() { return true; }
        @Override public void close() { pool.close(); }
    }
}
