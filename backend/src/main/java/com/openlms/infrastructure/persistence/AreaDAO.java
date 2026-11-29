package com.openlms.infrastructure.persistence;

import com.openlms.domain.model.Area;
import org.springframework.stereotype.Repository;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * DAO para consultar el catálogo de Áreas Temáticas (public.areas — RF04).
 */
@Repository
public class AreaDAO {

    private final DatabaseConfig databaseConfig;

    public AreaDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public List<Area> listarTodas() throws SQLException {
        String sql = "SELECT id, name, slug, description, icon_name FROM public.areas ORDER BY name ASC";
        List<Area> areas = new ArrayList<>();
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                areas.add(new Area(
                        (UUID) rs.getObject("id"),
                        rs.getString("name"),
                        rs.getString("slug"),
                        rs.getString("description"),
                        rs.getString("icon_name")
                ));
            }
        }
        return areas;
    }
}

