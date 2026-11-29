package com.openlms.application.service;

import com.openlms.domain.model.Course;
import com.openlms.domain.model.Lesson;
import com.openlms.domain.model.Section;
import com.openlms.infrastructure.persistence.CursoDAO;
import com.openlms.infrastructure.persistence.LeccionDAO;
import com.openlms.infrastructure.persistence.SeccionDAO;
import org.springframework.stereotype.Service;

import java.sql.SQLException;
import java.util.List;
import java.util.UUID;

/**
 * Servicio de Course Studio para Creación Docente, Estado Borrador/Publicado y Preview Libre (RF08, RF09, RF14).
 */
@Service
public class CourseStudioService {

    private final CursoDAO cursoDAO;
    private final SeccionDAO seccionDAO;
    private final LeccionDAO leccionDAO;

    public CourseStudioService(CursoDAO cursoDAO, SeccionDAO seccionDAO, LeccionDAO leccionDAO) {
        this.cursoDAO = cursoDAO;
        this.seccionDAO = seccionDAO;
        this.leccionDAO = leccionDAO;
    }

    public List<Course> listarCursosDelDocente(UUID instructorId) throws SQLException {
        List<Course> courses = cursoDAO.listarPorInstructor(instructorId);
        for (Course c : courses) {
            List<Section> sections = seccionDAO.listarPorCurso(c.getId());
            for (Section s : sections) {
                s.setLessons(leccionDAO.listarPorSeccion(s.getId()));
            }
            c.setSections(sections);
        }
        return courses;
    }

    public Course crearCursoBorrador(Course course) throws SQLException {
        return cursoDAO.crearCursoBorrador(course);
    }

    public void actualizarCurso(Course course) throws SQLException {
        cursoDAO.actualizarCurso(course);
    }

    public void publicarCurso(UUID courseId) throws SQLException {
        cursoDAO.publicarCurso(courseId);
    }

    public void despublicarCurso(UUID courseId) throws SQLException {
        cursoDAO.despublicarCursoRpc(courseId);
    }

    public Section agregarSeccion(Section section) throws SQLException {
        return seccionDAO.crearSeccion(section);
    }

    public Lesson agregarLeccion(Lesson lesson) throws SQLException {
        return leccionDAO.crearLeccion(lesson);
    }

    public void conmutarPreviewLibre(UUID lessonId, boolean isFreePreview) throws SQLException {
        leccionDAO.conmutarPreviewLibre(lessonId, isFreePreview);
    }
}

