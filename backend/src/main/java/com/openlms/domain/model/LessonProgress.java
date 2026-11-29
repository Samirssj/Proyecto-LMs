package com.openlms.domain.model;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * Entidad de dominio POO para el Progreso y Posición de Video por Lección (public.lesson_progress — RF06).
 */
public class LessonProgress {
    private UUID id;
    private UUID enrollmentId;
    private UUID lessonId;
    private boolean isCompleted;
    private int lastPositionSeconds;
    private OffsetDateTime completedAt;
    private OffsetDateTime updatedAt;

    public LessonProgress() {}

    public LessonProgress(UUID id, UUID enrollmentId, UUID lessonId, boolean isCompleted, int lastPositionSeconds) {
        this.id = id;
        this.enrollmentId = enrollmentId;
        this.lessonId = lessonId;
        this.isCompleted = isCompleted;
        this.lastPositionSeconds = Math.max(0, lastPositionSeconds);
        this.updatedAt = OffsetDateTime.now();
    }

    public void markCompleted() {
        this.isCompleted = true;
        this.completedAt = OffsetDateTime.now();
        this.updatedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getEnrollmentId() { return enrollmentId; }
    public void setEnrollmentId(UUID enrollmentId) { this.enrollmentId = enrollmentId; }
    public UUID getLessonId() { return lessonId; }
    public void setLessonId(UUID lessonId) { this.lessonId = lessonId; }
    public boolean isCompleted() { return isCompleted; }
    public void setCompleted(boolean completed) { isCompleted = completed; }
    public int getLastPositionSeconds() { return lastPositionSeconds; }
    public void setLastPositionSeconds(int lastPositionSeconds) { this.lastPositionSeconds = Math.max(0, lastPositionSeconds); }
    public OffsetDateTime getCompletedAt() { return completedAt; }
    public void setCompletedAt(OffsetDateTime completedAt) { this.completedAt = completedAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}

