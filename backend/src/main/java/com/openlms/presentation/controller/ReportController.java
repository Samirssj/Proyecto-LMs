package com.openlms.presentation.controller;

import com.openlms.application.service.ReportService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Controlador REST de Reportes Oficiales (/api/v1/reports/rp01 a /rp05 — Tabla 19 ERS).
 */
@RestController
@RequestMapping("/api/v1/reports")
public class ReportController {

    private final ReportService reportService;

    public ReportController(ReportService reportService) {
        this.reportService = reportService;
    }

    @GetMapping("/rp01")
    public ResponseEntity<List<Map<String, Object>>> rp01(@RequestParam("student_id") UUID studentId) throws Exception {
        return ResponseEntity.ok(reportService.obtenerRp01(studentId));
    }

    @GetMapping("/rp02")
    public ResponseEntity<List<Map<String, Object>>> rp02(@RequestParam("user_id") UUID userId) throws Exception {
        return ResponseEntity.ok(reportService.obtenerRp02(userId));
    }

    @GetMapping("/rp03")
    public ResponseEntity<List<Map<String, Object>>> rp03(@RequestParam("instructor_id") UUID instructorId) throws Exception {
        return ResponseEntity.ok(reportService.obtenerRp03(instructorId));
    }

    @GetMapping("/rp04")
    public ResponseEntity<List<Map<String, Object>>> rp04(@RequestParam("instructor_id") UUID instructorId) throws Exception {
        return ResponseEntity.ok(reportService.obtenerRp04(instructorId));
    }

    @GetMapping("/rp05")
    public ResponseEntity<List<Map<String, Object>>> rp05() throws Exception {
        return ResponseEntity.ok(reportService.obtenerRp05());
    }
}

