$(document).ready(function () {
  // Routes mapping hash to html template inside views/
  const routes = {
    '#dashboard': 'views/dashboard.html',
    '#recipes': 'views/recipes.html',
    '#meal-plans': 'views/meal-plans.html',
    '#external-api': 'views/external-api.html',
    '#profile': 'views/profile.html',
    '#login': 'views/login.html',
    '#register': 'views/register.html'
  };

  // Views that require an authenticated JWT session
  const protectedRoutes = ['#meal-plans', '#profile'];

  // Toast helper for user-friendly API feedback
  window.showToast = function (message, type = 'success') {
    const bgClass = type === 'error' ? 'bg-danger' : type === 'warning' ? 'bg-warning text-dark' : 'bg-success';
    const toastId = 'toast-' + Date.now();
    const html = `
      <div id="${toastId}" class="toast align-items-center text-white ${bgClass} border-0" role="alert">
        <div class="d-flex">
          <div class="toast-body">${escapeHtml(message)}</div>
          <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
        </div>
      </div>`;
    $('#toast-container').append(html);
    const el = document.getElementById(toastId);
    const toast = new bootstrap.Toast(el, { delay: 3500 });
    toast.show();
    el.addEventListener('hidden.bs.toast', () => el.remove());
  };

  // Prevent XSS when rendering dynamic data from DB or external API
  window.escapeHtml = function (str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"')
      .replace(/'/g, '\'')
  };

  // Sync navbar with current JWT authentication state
  window.onAuthChanged = function () {
    if (AuthStorage.isLoggedIn()) {
      const user = AuthStorage.getUser();
      $('.auth-guest').addClass('d-none');
      $('.auth-user').removeClass('d-none');
      $('#nav-user-name').text(user.full_name || 'Profile');
      if (AuthStorage.isAdmin()) {
        $('#nav-role-badge').removeClass('d-none');
      } else {
        $('#nav-role-badge').addClass('d-none');
      }
    } else {
      $('.auth-guest').removeClass('d-none');
      $('.auth-user').addClass('d-none');
      $('#nav-role-badge').addClass('d-none');
    }
  };

  // Logout button handler
  $('#btn-logout').on('click', function () {
    AuthStorage.clearSession();
    window.onAuthChanged();
    showToast('You have been logged out.', 'success');
    window.location.hash = '#login';
  });

  // Load view HTML and initialize its API bindings
  function loadView() {
    let hash = window.location.hash || '#dashboard';

    // Route guard for protected views
    if (protectedRoutes.includes(hash) && !AuthStorage.isLoggedIn()) {
      showToast('Please log in to access this page.', 'warning');
      window.location.hash = '#login';
      return;
    }

    let viewUrl = routes[hash] || 'views/dashboard.html';

    // Update active state in nav links
    $('.navbar-nav .nav-link').removeClass('active');
    $(`.navbar-nav .nav-link[href="${hash}"]`).addClass('active');

    // Fetch view file content dynamically
    $.get(viewUrl, function (data) {
      $('#app-view').html(data);
      initViewController(hash);
    }).fail(function () {
      $('#app-view').html('<div class="alert alert-danger">Error: View could not be loaded.</div>');
    });
  }

  // Dispatch view-specific REST API initialization
  function initViewController(hash) {
    switch (hash) {
      case '#dashboard':
        initDashboard();
        break;
      case '#recipes':
        initRecipes();
        break;
      case '#meal-plans':
        initMealPlans();
        break;
      case '#external-api':
        initExternalApi();
        break;
      case '#profile':
        initProfile();
        break;
      case '#login':
        initLogin();
        break;
      case '#register':
        initRegister();
        break;
    }
  }

  // ==========================
  // 1. AUTH: LOGIN & REGISTER
  // ==========================
  function initLogin() {
    $('#login-form').on('submit', function (e) {
      e.preventDefault();
      const email = $('#login-email').val().trim();
      const password = $('#login-password').val();
      const $err = $('#login-error').addClass('d-none');

      ApiClient.post('/auth/login', { email, password })
        .done((res) => {
          AuthStorage.setSession(res.token, res.user);
          window.onAuthChanged();
          showToast(`Welcome back, ${res.user.full_name}!`, 'success');
          window.location.hash = '#dashboard';
        })
        .fail((xhr) => {
          $err.text(getApiErrorMessage(xhr, 'Invalid email or password.')).removeClass('d-none');
        });
    });
  }

  function initRegister() {
    $('#register-form').on('submit', function (e) {
      e.preventDefault();
      const full_name = $('#register-name').val().trim();
      const email = $('#register-email').val().trim();
      const password = $('#register-password').val();
      const $err = $('#register-error').addClass('d-none');

      ApiClient.post('/auth/register', { full_name, email, password })
        .done((res) => {
          AuthStorage.setSession(res.token, res.user);
          window.onAuthChanged();
          showToast('Account created successfully!', 'success');
          window.location.hash = '#dashboard';
        })
        .fail((xhr) => {
          $err.text(getApiErrorMessage(xhr, 'Registration failed.')).removeClass('d-none');
        });
    });
  }

  // ==========================
  // 2. DASHBOARD
  // ==========================
  function initDashboard() {
    ApiClient.get('/recipes').done((recipes) => {
      $('#stat-total-recipes').text(recipes.length);
    });
    ApiClient.get('/categories').done((categories) => {
      $('#stat-total-categories').text(categories.length);
    });
    if (AuthStorage.isLoggedIn()) {
      ApiClient.get('/meal-plans').done((plans) => {
        $('#stat-my-meals').text(plans.length);
      });
    } else {
      $('#stat-my-meals').text('0');
    }
  }

  // ==========================
  // 3. RECIPES + REVIEWS CRUD
  // ==========================
  function initRecipes() {
    loadCategoriesDropdown();
    loadRecipesList();

    $('#recipe-search-form').on('submit', function (e) {
      e.preventDefault();
      loadRecipesList($('#recipe-search-input').val().trim(), $('#recipe-category-filter').val());
    });

    $('#recipe-category-filter').on('change', function () {
      loadRecipesList($('#recipe-search-input').val().trim(), $(this).val());
    });

    if (AuthStorage.isLoggedIn()) {
      $('#btn-open-create-recipe').removeClass('d-none');
    }

    $('#recipe-form').on('submit', function (e) {
      e.preventDefault();
      const id = $('#recipe-id').val();
      const payload = {
        title: $('#recipe-title').val().trim(),
        category_id: parseInt($('#recipe-category-id').val(), 10),
        description: $('#recipe-description').val().trim(),
        prep_time_minutes: parseInt($('#recipe-prep-time').val() || 0, 10),
        cook_time_minutes: parseInt($('#recipe-cook-time').val() || 0, 10),
        calories: parseInt($('#recipe-calories').val() || 0, 10)
      };

      const req = id
        ? ApiClient.put(`/recipes/${id}`, payload)
        : ApiClient.post('/recipes', payload);

      req.done(() => {
        showToast(id ? 'Recipe updated!' : 'Recipe created!', 'success');
        bootstrap.Modal.getInstance(document.getElementById('recipeModal'))?.hide();
        loadRecipesList();
      }).fail((xhr) => {
        showToast(getApiErrorMessage(xhr), 'error');
      });
    });

    // Review form submission
    $('#review-form').on('submit', function (e) {
      e.preventDefault();
      const recipe_id = parseInt($('#review-recipe-id').val(), 10);
      const rating = parseInt($('#review-rating').val(), 10);
      const comment = $('#review-comment').val().trim();

      ApiClient.post('/reviews', { recipe_id, rating, comment })
        .done(() => {
          showToast('Review added!', 'success');
          $('#review-comment').val('');
          loadReviews(recipe_id);
        })
        .fail((xhr) => {
          showToast(getApiErrorMessage(xhr), 'error');
        });
    });
  }

  function loadCategoriesDropdown() {
    ApiClient.get('/categories').done((categories) => {
      const $filter = $('#recipe-category-filter');
      const $select = $('#recipe-category-id');
      $filter.find('option:not(:first)').remove();
      $select.empty();

      categories.forEach((cat) => {
        const opt = `<option value="${cat.id}">${escapeHtml(cat.name)}</option>`;
        $filter.append(opt);
        $select.append(opt);
      });
    });
  }

  function loadRecipesList(search = '', categoryId = '') {
    const params = [];
    if (search) params.push(`search=${encodeURIComponent(search)}`);
    if (categoryId) params.push(`category_id=${encodeURIComponent(categoryId)}`);
    const query = params.length ? `?${params.join('&')}` : '';

    ApiClient.get(`/recipes${query}`).done((recipes) => {
      const $list = $('#recipes-list').empty();
      if (!recipes.length) {
        $list.html('<div class="col-12"><div class="alert alert-info">No recipes found.</div></div>');
        return;
      }

      const currentUser = AuthStorage.getUser();
      recipes.forEach((r) => {
        const canModify = currentUser && (Number(currentUser.id) === Number(r.user_id) || currentUser.role === 'admin');
        const actions = canModify
          ? `
            <button class="btn btn-sm btn-outline-primary btn-edit-recipe" data-id="${r.id}">Edit</button>
            <button class="btn btn-sm btn-outline-danger btn-delete-recipe" data-id="${r.id}">Delete</button>
          `
          : '';

        $list.append(`
          <div class="col-md-4 mb-3">
            <div class="card h-100 shadow-sm">
              <div class="card-body d-flex flex-column">
                <span class="badge bg-success mb-2 align-self-start">${escapeHtml(r.category_name || 'Recipe')}</span>
                <h5 class="card-title">${escapeHtml(r.title)}</h5>
                <p class="card-text text-muted small flex-grow-1">${escapeHtml(r.description || '')}</p>
                <div class="small text-secondary mb-3">
                  <i class="fa-regular fa-clock me-1"></i>${(Number(r.prep_time_minutes) || 0) + (Number(r.cook_time_minutes) || 0)} min
                  • <i class="fa-solid fa-fire me-1"></i>${r.calories || 0} kcal
                </div>
                <div class="d-flex gap-2 flex-wrap">
                  <button class="btn btn-sm btn-outline-secondary btn-view-reviews" data-id="${r.id}" data-title="${escapeHtml(r.title)}">Reviews</button>
                  ${actions}
                </div>
              </div>
            </div>
          </div>
        `);
      });

      $('.btn-edit-recipe').on('click', function () {
        const id = $(this).data('id');
        ApiClient.get(`/recipes/${id}`).done((r) => {
          $('#recipe-id').val(r.id);
          $('#recipe-title').val(r.title);
          $('#recipe-category-id').val(r.category_id);
          $('#recipe-description').val(r.description);
          $('#recipe-prep-time').val(r.prep_time_minutes);
          $('#recipe-cook-time').val(r.cook_time_minutes);
          $('#recipe-calories').val(r.calories);
          $('#recipeModalTitle').text('Edit Recipe');
          new bootstrap.Modal(document.getElementById('recipeModal')).show();
        });
      });

      $('.btn-delete-recipe').on('click', function () {
        const id = $(this).data('id');
        if (!confirm('Are you sure you want to delete this recipe?')) return;
        ApiClient.delete(`/recipes/${id}`)
          .done(() => {
            showToast('Recipe deleted.', 'success');
            loadRecipesList();
          })
          .fail((xhr) => showToast(getApiErrorMessage(xhr), 'error'));
      });

      $('.btn-view-reviews').on('click', function () {
        const id = $(this).data('id');
        const title = $(this).data('title');
        $('#review-recipe-id').val(id);
        $('#reviewsModalTitle').text(`Reviews: ${title}`);
        loadReviews(id);
        new bootstrap.Modal(document.getElementById('reviewsModal')).show();
      });
    });
  }

  function loadReviews(recipeId) {
    ApiClient.get(`/recipes/${recipeId}/reviews`).done((data) => {
      const avg = data.stats && data.stats.average_rating ? Number(data.stats.average_rating).toFixed(1) : 'N/A';
      $('#reviews-avg-rating').text(avg);
      const $container = $('#reviews-list').empty();
      if (!data.reviews || !data.reviews.length) {
        $container.html('<p class="text-muted mb-0">No reviews yet. Be the first to rate this recipe!</p>');
        return;
      }
      data.reviews.forEach((rev) => {
        $container.append(`
          <div class="border-bottom pb-2 mb-2">
            <strong>${escapeHtml(rev.user_name || 'User')}</strong>
            <span class="badge bg-warning text-dark ms-2">${rev.rating}/5 ★</span>
            <p class="mb-0 small">${escapeHtml(rev.comment || '')}</p>
          </div>
        `);
      });
    });
  }

  // ==========================
  // 4. MEAL PLANS CRUD
  // ==========================
  function initMealPlans() {
    loadMealPlanRecipes();
    loadMealPlans();

    $('#meal-plan-form').on('submit', function (e) {
      e.preventDefault();
      const payload = {
        recipe_id: parseInt($('#mp-recipe-id').val(), 10),
        plan_date: $('#mp-date').val(),
        meal_type: $('#mp-meal-type').val()
      };

      ApiClient.post('/meal-plans', payload)
        .done(() => {
          showToast('Meal scheduled!', 'success');
          loadMealPlans();
        })
        .fail((xhr) => showToast(getApiErrorMessage(xhr), 'error'));
    });

    $('#mp-filter-date').on('change', function () {
      loadMealPlans($(this).val());
    });
  }

  function loadMealPlanRecipes() {
    ApiClient.get('/recipes').done((recipes) => {
      const $select = $('#mp-recipe-id').empty();
      recipes.forEach((r) => {
        $select.append(`<option value="${r.id}">${escapeHtml(r.title)}</option>`);
      });
    });
  }

  function loadMealPlans(date = '') {
    const query = date ? `?date=${encodeURIComponent(date)}` : '';
    ApiClient.get(`/meal-plans${query}`).done((plans) => {
      const $tbody = $('#meal-plans-table-body').empty();
      if (!plans.length) {
        $tbody.html('<tr><td colspan="4" class="text-center text-muted">No meals scheduled yet.</td></tr>');
        return;
      }

      plans.forEach((p) => {
        $tbody.append(`
          <tr>
            <td>${escapeHtml(p.plan_date)}</td>
            <td><span class="badge bg-secondary text-capitalize">${escapeHtml(p.meal_type)}</span></td>
            <td>${escapeHtml(p.recipe_title || 'Recipe #' + p.recipe_id)}</td>
            <td>
              <button class="btn btn-sm btn-outline-danger btn-delete-mp" data-id="${p.id}">Remove</button>
            </td>
          </tr>
        `);
      });

      $('.btn-delete-mp').on('click', function () {
        const id = $(this).data('id');
        ApiClient.delete(`/meal-plans/${id}`)
          .done(() => {
            showToast('Meal plan entry removed.', 'success');
            loadMealPlans(date);
          })
          .fail((xhr) => showToast(getApiErrorMessage(xhr), 'error'));
      });
    });
  }

  // ==========================
  // 5. EXTERNAL API (TheMealDB)
  // ==========================
  function initExternalApi() {
    $('#external-search-form').on('submit', function (e) {
      e.preventDefault();
      const q = $('#external-search-input').val().trim();
      const $results = $('#external-results').html('<div class="col-12 text-center py-4"><div class="spinner-border text-success"></div></div>');

      ApiClient.get(`/external/meals?q=${encodeURIComponent(q)}`)
        .done((res) => {
          $results.empty();
          if (!res.available) {
            $results.html(`<div class="col-12"><div class="alert alert-warning">${escapeHtml(res.message || 'External API unavailable.')}</div></div>`);
            return;
          }
          if (!res.meals || !res.meals.length) {
            $results.html('<div class="col-12"><div class="alert alert-info">No meals found for that search.</div></div>');
            return;
          }

          res.meals.forEach((m) => {
            $results.append(`
              <div class="col-md-4 mb-3">
                <div class="card h-100 shadow-sm">
                  ${m.thumbnail ? `<img src="${escapeHtml(m.thumbnail)}" class="card-img-top" alt="${escapeHtml(m.title)}">` : ''}
                  <div class="card-body">
                    <span class="badge bg-info text-dark mb-1">${escapeHtml(m.category)}</span>
                    <span class="badge bg-light text-dark mb-1">${escapeHtml(m.area)}</span>
                    <h5 class="card-title mt-1">${escapeHtml(m.title)}</h5>
                    <p class="card-text small text-muted">${escapeHtml((m.instructions || '').slice(0, 140))}...</p>
                  </div>
                </div>
              </div>
            `);
          });
        })
        .fail((xhr) => {
          $results.html(`<div class="col-12"><div class="alert alert-danger">${escapeHtml(getApiErrorMessage(xhr))}</div></div>`);
        });
    });
  }

  // ==========================
  // 6. PROFILE
  // ==========================
  function initProfile() {
    const user = AuthStorage.getUser();
    if (!user) return;

    ApiClient.get(`/users/${user.id}`).done((data) => {
      $('#profile-name').val(data.full_name);
      $('#profile-email').val(data.email);
      $('#profile-role').text(data.role);
    });

    $('#profile-form').on('submit', function (e) {
      e.preventDefault();
      const payload = {
        full_name: $('#profile-name').val().trim(),
        email: $('#profile-email').val().trim()
      };
      const newPassword = $('#profile-password').val();
      if (newPassword) payload.password = newPassword;

      ApiClient.put(`/users/${user.id}`, payload)
        .done((updated) => {
          AuthStorage.setSession(AuthStorage.getToken(), updated);
          window.onAuthChanged();
          $('#profile-password').val('');
          showToast('Profile updated!', 'success');
        })
        .fail((xhr) => showToast(getApiErrorMessage(xhr), 'error'));
    });
  }

  // Initialize navbar state & load first view
  window.onAuthChanged();
  $(window).on('hashchange', loadView);
  loadView();
});