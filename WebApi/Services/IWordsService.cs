<<<<<<< HEAD
﻿namespace WebApi.Services;
=======
namespace WebApi.Services;
>>>>>>> origin/master

public interface IWordsService
{
    Task<List<string>> GetRandomWordsAsync(int count);
}