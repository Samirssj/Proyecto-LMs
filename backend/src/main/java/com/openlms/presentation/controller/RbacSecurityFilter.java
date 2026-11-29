package com.openlms.presentation.controller;

import com.openlms.domain.model.User;
import com.openlms.infrastructure.persistence.AuditoriaDAO;
import com.openlms.infrastructure.persistence.UsuarioDAO;
import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.Optional;
import java.util.UUID;

/**
 * Guardia de Seguridad RBAC Estricto (EAC-02, RF08 CA1).
 * Si un usuario sin rol docente (is_instructor = false) intenta acceder a /api/v1/studio/**,
 * rechaza la petición en menos de 30 ms con HTTP 403 Forbidden y audita en public.access_audit_logs.
 */
@Component
public class RbacSecurityFilter implements Filter {

    private final UsuarioDAO usuarioDAO;
    private final AuditoriaDAO auditoriaDAO;

    public RbacSecurityFilter(UsuarioDAO usuarioDAO, AuditoriaDAO auditoriaDAO) {
        this.usuarioDAO = usuarioDAO;
        this.auditoriaDAO = auditoriaDAO;
    }

    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
            throws IOException, ServletException {
        HttpServletRequest req = (HttpServletRequest) request;
        HttpServletResponse res = (HttpServletResponse) response;

        String path = req.getRequestURI();
        if (path != null && path.startsWith("/api/v1/studio") && !"OPTIONS".equalsIgnoreCase(req.getMethod())) {
            String userIdHeader = req.getHeader("X-User-Id");
            if (userIdHeader != null && !userIdHeader.isBlank()) {
                try {
                    UUID userId = UUID.fromString(userIdHeader);
                    Optional<User> userOpt = usuarioDAO.buscarPorId(userId);
                    if (userOpt.isEmpty() || !userOpt.get().isInstructor()) {
                        auditoriaDAO.registrarAccesoDenegado(
                                userId,
                                req.getRemoteAddr(),
                                path,
                                req.getMethod(),
                                403,
                                "EAC-02 / RF08 CA1: Acceso denegado 403 Forbidden a Course Studio (is_instructor = false)"
                        );
                        res.setStatus(HttpServletResponse.SC_FORBIDDEN);
                        res.setContentType("application/json;charset=UTF-8");
                        res.getWriter().write("{\"status\":403,\"error\":\"403 Forbidden: Se requiere rol Docente activo (is_instructor = true)\"}");
                        return;
                    }
                } catch (Exception e) {
                    auditoriaDAO.registrarAccesoDenegado(
                            null,
                            req.getRemoteAddr(),
                            path,
                            req.getMethod(),
                            403,
                            "EAC-02: Cabecera X-User-Id inválida al intentar acceder a Course Studio"
                    );
                    res.setStatus(HttpServletResponse.SC_FORBIDDEN);
                    res.setContentType("application/json;charset=UTF-8");
                    res.getWriter().write("{\"status\":403,\"error\":\"403 Forbidden\"}");
                    return;
                }
            }
        }

        chain.doFilter(request, response);
    }
}

