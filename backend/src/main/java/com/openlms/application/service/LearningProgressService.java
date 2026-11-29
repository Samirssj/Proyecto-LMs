package com.openlms.application.service;

import com.openlms.domain.model.Enrollment;
import com.openlms.domain.model.LessonProgress;
import com.openlms.infrastructure.persistence.MatriculaDAO;
import com.openlms.infrastructure.persistence.ProgresoDAO;
import org.springframework.stereotype.Service;

import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;

/**
 * Servicio de Matrícula Gratuita Directa (RN01, RN06) y Sincronización de Avance por Segundo (RF06, RF10).
 */
@Service
public class LearningProgressService {

    private final MatriculaDAO matriculaDAO;
    private final ProgresoDAO progresoDAO;

    public LearningProgressService(MatriculaDAO matriculaDAO, ProgresoDAO progresoDAO) {
        this.matriculaDAO = matriculaDAO;
        this.progresoDAO = progresoDAO;
    }

    public Optional<Enrollment> buscarMatriculaExistente(UUID studentId, UUID courseId) throws SQLException {
        return matriculaDAO.buscarMatricula(studentId, courseId);
    }

    public Enrollment inscribirGratis(UUID studentId, UUID courseId) throws SQLException {
        return matriculaDAO.crearMatriculaGratuita(studentId, courseId);
    }

    public boolean conmutarFavorito(UUID userId, UUID courseId) throws SQLException {
        return matriculaDAO.conmutarFavorito(userId, courseId);
    }

    public LessonProgress actualizarProgresoLeccion(
            UUID enrollmentId,
            UUID lessonId,
            boolean isCompleted,
            int lastPositionSeconds
    ) throws SQLException {
        return progresoDAO.guardarProgresoLeccion(enrollmentId, lessonId, isCompleted, lastPositionSeconds);
    }
}

