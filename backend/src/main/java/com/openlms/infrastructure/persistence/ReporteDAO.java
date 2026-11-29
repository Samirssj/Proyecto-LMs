package com.openlms.infrastructure.persistence;

import org.springframework.stereotype.Repository;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * DAO para consultar las 5 Vistas Oficiales de Reportes (Tabla 19 ERS: vw_rp01 a vw_rp05).
 */
@Repository
public class ReporteDAO {

    private final DatabaseConfig databaseConfig;

    public ReporteDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public List<Map<String, Object>> consultarRp01ProgresoEstudiante(UUID studentId) throws SQLException {
        return queryView("SELECT * FROM public.vw_rp01_student_progress WHERE student_id = ?::uuid", studentId);
    }

    public List<Map<String, Object>> consultarRp02InscritosYFavoritos(UUID userId) throws SQLException {
        return queryView("SELECT * FROM public.vw_rp02_enrolled_and_favorites WHERE user_id = ?::uuid", userId);
    }

    public List<Map<String, Object>> consultarRp03InscritosPorCurso(UUID instructorId) throws SQLException {
        return queryView("SELECT * FROM public.vw_rp03_enrolled_by_course WHERE instructor_id = ?::uuid", instructorId);
    }

    public List<Map<String, Object>> consultarRp04EstadoCursosDocente(UUID instructorId) throws SQLException {
        return queryView("SELECT * FROM public.vw_rp04_instructor_courses_status WHERE instructor_id = ?::uuid", instructorId);
    }

    public List<Map<String, Object>> consultarRp05AuditoriaAccesos() throws SQLException {
        return queryView("SELECT * FROM public.vw_rp05_access_audit_logs ORDER BY occurred_at DESC LIMIT 250", null);
    }

    private List<Map<String, Object>> queryView(String sql, UUID filterId) throws SQLException {
        List<Map<String, Object>> rows = new ArrayList<>();
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            if (filterId != null) {
                ps.setObject(1, filterId);
            }
            try (ResultSet rs = ps.executeQuery()) {
                ResultSetMetaData meta = rs.getMetaData();
                int cols = meta.getColumnCount();
                while (rs.next()) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    for (int i = 1; i <= cols; i++) {
                        row.put(meta.getColumnLabel(i), rs.getObject(i));
                    }
                    rows.add(row);
                }
            }
        }
        return rows;
    }
}

