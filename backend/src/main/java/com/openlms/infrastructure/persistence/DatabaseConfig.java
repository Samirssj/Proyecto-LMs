package com.openlms.infrastructure.persistence;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;

/**
 * Configuración centralizada de acceso a datos JDBC con pool HikariCP hacia Supabase PostgreSQL 16.
 */
@Configuration
public class DatabaseConfig {

    private final DataSource dataSource;

    @Value("${supabase.project-id:fwcusczcthoyhvdhaypu}")
    private String supabaseProjectId;

    @Value("${supabase.url:https://fwcusczcthoyhvdhaypu.supabase.co}")
    private String supabaseUrl;

    public DatabaseConfig(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    public Connection getConnection() throws SQLException {
        return dataSource.getConnection();
    }

    public String getSupabaseProjectId() {
        return supabaseProjectId;
    }

    public String getSupabaseUrl() {
        return supabaseUrl;
    }
}

