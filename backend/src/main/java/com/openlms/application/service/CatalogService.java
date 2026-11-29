package com.openlms.application.service;

import com.openlms.domain.model.Area;
import com.openlms.domain.model.Course;
import com.openlms.domain.model.Section;
import com.openlms.infrastructure.persistence.AreaDAO;
import com.openlms.infrastructure.persistence.CursoDAO;
import com.openlms.infrastructure.persistence.LeccionDAO;
import com.openlms.infrastructure.persistence.SeccionDAO;
import org.springframework.stereotype.Service;

import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Servicio del Catálogo Público y Previsualización Libre (RF04, RF05, RF09, RF11).
 */
@Service
public class CatalogService {

    private final AreaDAO areaDAO;
    private final CursoDAO cursoDAO;
    private final SeccionDAO seccionDAO;
    private final LeccionDAO leccionDAO;

    public CatalogService(AreaDAO areaDAO, CursoDAO cursoDAO, SeccionDAO seccionDAO, LeccionDAO leccionDAO) {
        this.areaDAO = areaDAO;
        this.cursoDAO = cursoDAO;
        this.seccionDAO = seccionDAO;
        this.leccionDAO = leccionDAO;
    }

    public List<Area> listarAreas() throws SQLException {
        return areaDAO.listarTodas();
    }

    public List<Course> buscarCursosPublicados(UUID areaId, String q) throws SQLException {
        return cursoDAO.listarCursosPublicados(areaId, q);
    }

    public Optional<Course> obtenerDetallePorSlug(String slug) throws SQLException {
        Optional<Course> courseOpt = cursoDAO.buscarPorSlug(slug);
        if (courseOpt.isPresent()) {
            Course course = courseOpt.get();
            List<Section> sections = seccionDAO.listarPorCurso(course.getId());
            for (Section sec : sections) {
                sec.setLessons(leccionDAO.listarPorSeccion(sec.getId()));
            }
            course.setSections(sections);
        }
        return courseOpt;
    }
}

