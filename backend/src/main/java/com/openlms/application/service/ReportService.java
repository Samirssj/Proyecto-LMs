package com.openlms.application.service;

import com.openlms.infrastructure.persistence.ReporteDAO;
import org.springframework.stereotype.Service;

import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Servicio de Generación y Exportación de los 5 Reportes Oficiales (RP01 a RP05 — Tabla 19 ERS).
 */
@Service
public class ReportService {

    private final ReporteDAO reporteDAO;

    public ReportService(ReporteDAO reporteDAO) {
        this.reporteDAO = reporteDAO;
    }

    public List<Map<String, Object>> obtenerRp01(UUID studentId) throws SQLException {
        return reporteDAO.consultarRp01ProgresoEstudiante(studentId);
    }

    public List<Map<String, Object>> obtenerRp02(UUID userId) throws SQLException {
        return reporteDAO.consultarRp02InscritosYFavoritos(userId);
    }

    public List<Map<String, Object>> obtenerRp03(UUID instructorId) throws SQLException {
        return reporteDAO.consultarRp03InscritosPorCurso(instructorId);
    }

    public List<Map<String, Object>> obtenerRp04(UUID instructorId) throws SQLException {
        return reporteDAO.consultarRp04EstadoCursosDocente(instructorId);
    }

    public List<Map<String, Object>> obtenerRp05() throws SQLException {
        return reporteDAO.consultarRp05AuditoriaAccesos();
    }
}

