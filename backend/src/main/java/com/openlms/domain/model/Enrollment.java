package com.openlms.domain.model;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * Entidad de dominio POO para la Matrícula Gratuita de un Estudiante (public.enrollments — RN01, RN06, RF10).
 */
public class Enrollment {
    private UUID id;
    private UUID studentId;
    private UUID courseId;
    private boolean isFavorite;
    private BigDecimal progressPercent;
    private UUID lastLessonId;
    private OffsetDateTime enrolledAt;
    private OffsetDateTime lastActivityAt;
    private OffsetDateTime completedAt;

    public Enrollment() {
        this.progressPercent = BigDecimal.ZERO;
        this.isFavorite = false;
    }

    public Enrollment(UUID id, UUID studentId, UUID courseId, boolean isFavorite,
                      BigDecimal progressPercent, UUID lastLessonId) {
        this.id = id;
        this.studentId = studentId;
        this.courseId = courseId;
        this.isFavorite = isFavorite;
        this.progressPercent = progressPercent != null ? progressPercent : BigDecimal.ZERO;
        this.lastLessonId = lastLessonId;
        this.enrolledAt = OffsetDateTime.now();
        this.lastActivityAt = OffsetDateTime.now();
    }

    /**
     * Recalcula automáticamente el porcentaje de avance (0..100%) al completar lecciones (RF06 CA3).
     */
    public BigDecimal calculateProgressPercent(int completedLessons, int totalLessons) {
        if (totalLessons <= 0) {
            this.progressPercent = BigDecimal.ZERO;
            return this.progressPercent;
        }
        double pct = Math.min(100.0, ((double) completedLessons / totalLessons) * 100.0);
        this.progressPercent = BigDecimal.valueOf(pct).setScale(2, RoundingMode.HALF_UP);
        this.lastActivityAt = OffsetDateTime.now();
        if (this.progressPercent.compareTo(BigDecimal.valueOf(100)) >= 0) {
            this.completedAt = OffsetDateTime.now();
        }
        return this.progressPercent;
    }

    public boolean toggleFavorite() {
        this.isFavorite = !this.isFavorite;
        return this.isFavorite;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getStudentId() { return studentId; }
    public void setStudentId(UUID studentId) { this.studentId = studentId; }
    public UUID getCourseId() { return courseId; }
    public void setCourseId(UUID courseId) { this.courseId = courseId; }
    public boolean isFavorite() { return isFavorite; }
    public void setFavorite(boolean favorite) { isFavorite = favorite; }
    public BigDecimal getProgressPercent() { return progressPercent; }
    public void setProgressPercent(BigDecimal progressPercent) { this.progressPercent = progressPercent; }
    public UUID getLastLessonId() { return lastLessonId; }
    public void setLastLessonId(UUID lastLessonId) { this.lastLessonId = lastLessonId; }
    public OffsetDateTime getEnrolledAt() { return enrolledAt; }
    public void setEnrolledAt(OffsetDateTime enrolledAt) { this.enrolledAt = enrolledAt; }
    public OffsetDateTime getLastActivityAt() { return lastActivityAt; }
    public void setLastActivityAt(OffsetDateTime lastActivityAt) { this.lastActivityAt = lastActivityAt; }
    public OffsetDateTime getCompletedAt() { return completedAt; }
    public void setCompletedAt(OffsetDateTime completedAt) { this.completedAt = completedAt; }
}

