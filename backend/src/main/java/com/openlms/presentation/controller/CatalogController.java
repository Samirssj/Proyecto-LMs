package com.openlms.presentation.controller;

import com.openlms.application.service.CatalogService;
import com.openlms.domain.model.Area;
import com.openlms.domain.model.Course;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Controlador REST del Catálogo Público y Detalle de Curso (/api/v1/catalog/* y /api/v1/courses/{slug}).
 */
@RestController
@RequestMapping("/api/v1")
public class CatalogController {

    private final CatalogService catalogService;

    public CatalogController(CatalogService catalogService) {
        this.catalogService = catalogService;
    }

    @GetMapping("/catalog/areas")
    public ResponseEntity<List<Area>> listarAreas() throws Exception {
        return ResponseEntity.ok(catalogService.listarAreas());
    }

    @GetMapping("/catalog/courses")
    public ResponseEntity<List<Course>> listarCursos(
            @RequestParam(value = "area", required = false) String areaStr,
            @RequestParam(value = "q", required = false) String q
    ) throws Exception {
        UUID areaId = (areaStr != null && !areaStr.isBlank() && !"all".equalsIgnoreCase(areaStr))
                ? UUID.fromString(areaStr)
                : null;
        return ResponseEntity.ok(catalogService.buscarCursosPublicados(areaId, q));
    }

    @GetMapping("/courses/{slug}")
    public ResponseEntity<Course> obtenerDetalleCurso(@PathVariable("slug") String slug) throws Exception {
        Optional<Course> opt = catalogService.obtenerDetallePorSlug(slug);
        return opt.map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.notFound().build());
    }
}

