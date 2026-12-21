const API_BASE_URL = 'http://localhost/AhmadAlomarWP/IT-2001-Web-Programming--Ahmad-Alabd-Alomar/backend';

const AuthStorage = {
    getToken() {
        return localStorage.getItem('jwt_token');
    },
    getUser() {
        const raw = localStorage.getItem('auth_user');
        try {
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    },
    setSession(token, user) {
        localStorage.setItem('jwt_token', token);
        localStorage.setItem('auth_user', JSON.stringify(user));
    },
    clearSession() {
        localStorage.removeItem('jwt_token');
        localStorage.removeItem('auth_user');
    },
    isLoggedIn() {
        return Boolean(this.getToken() && this.getUser());
    },
    isAdmin() {
        const user = this.getUser();
        return Boolean(user && user.role === 'admin');
    }
};

const ApiClient = {
    request(method, endpoint, data = null) {
        const token = AuthStorage.getToken();
        const headers = {
            'Accept': 'application/json'
        };

        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const ajaxConfig = {
            url: `${API_BASE_URL}${endpoint}`,
            method: method,
            headers: headers,
            dataType: 'json'
        };

        if (data !== null && (method === 'POST' || method === 'PUT')) {
            ajaxConfig.contentType = 'application/json';
            ajaxConfig.data = JSON.stringify(data);
        }

        return $.ajax(ajaxConfig).fail((xhr) => {
            // Auto-clear expired or invalid session on 401 (except during login/register)
            if (xhr.status === 401 && !endpoint.startsWith('/auth/login') && !endpoint.startsWith('/auth/register')) {
                AuthStorage.clearSession();
                if (typeof window.onAuthChanged === 'function') {
                    window.onAuthChanged();
                }
                window.location.hash = '#login';
            }
        });
    },

    get(endpoint) {
        return this.request('GET', endpoint);
    },
    post(endpoint, data) {
        return this.request('POST', endpoint, data);
    },
    put(endpoint, data) {
        return this.request('PUT', endpoint, data);
    },
    delete(endpoint) {
        return this.request('DELETE', endpoint);
    }
};

function getApiErrorMessage(xhr, fallback = 'Something went wrong. Please try again.') {
    if (xhr && xhr.responseJSON && xhr.responseJSON.error) {
        return xhr.responseJSON.error;
    }
    return fallback;
}