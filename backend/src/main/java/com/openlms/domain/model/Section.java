package com.openlms.domain.model;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Entidad de dominio POO para una Sección del Temario (public.sections).
 */
public class Section {
    private UUID id;
    private UUID courseId;
    private String title;
    private int sortOrder;
    private OffsetDateTime createdAt;
    private List<Lesson> lessons = new ArrayList<>();

    public Section() {}

    public Section(UUID id, UUID courseId, String title, int sortOrder) {
        this.id = id;
        this.courseId = courseId;
        this.title = title;
        this.sortOrder = sortOrder;
        this.createdAt = OffsetDateTime.now();
    }

    public void addLesson(Lesson lesson) {
        if (lesson != null) {
            lesson.setSectionId(this.id);
            this.lessons.add(lesson);
        }
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getCourseId() { return courseId; }
    public void setCourseId(UUID courseId) { this.courseId = courseId; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public int getSortOrder() { return sortOrder; }
    public void setSortOrder(int sortOrder) { this.sortOrder = sortOrder; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public List<Lesson> getLessons() { return lessons; }
    public void setLessons(List<Lesson> lessons) { this.lessons = lessons; }
}

